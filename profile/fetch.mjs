// Reads public GitHub data with the GraphQL API and saves it to profile/data/github.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('fetch: GITHUB_TOKEN is not set, skipping. Cards will use sample data.');
  process.exit(0);
}
const cfg = JSON.parse(await readFile(path.join(HERE, 'config.json'), 'utf8'));
const login = cfg.username;

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors)}`);
  return json.data;
}

const MAIN = `query($login:String!){
  user(login:$login){
    login
    followers{ totalCount }
    pullRequests{ totalCount }
    issues{ totalCount }
    contributionsCollection{
      totalCommitContributions
      contributionCalendar{
        totalContributions
        weeks{ contributionDays{ date contributionCount contributionLevel } }
      }
    }
  }
}`;
const REPOS = `query($login:String!,$after:String){
  user(login:$login){
    repositories(ownerAffiliations:OWNER,isFork:false,first:100,after:$after,orderBy:{field:PUSHED_AT,direction:DESC}){
      totalCount
      pageInfo{ hasNextPage endCursor }
      nodes{
        name stargazerCount
        primaryLanguage{ name }
        languages(first:10,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } }
      }
    }
  }
}`;

const u = (await gql(MAIN, { login })).user;
if (!u) throw new Error(`User ${login} not found`);

const repos = [];
let after = null, repoTotal = 0;
for (;;) {
  const r = (await gql(REPOS, { login, after })).user.repositories;
  repoTotal = r.totalCount;
  repos.push(...r.nodes);
  if (!r.pageInfo.hasNextPage) break;
  after = r.pageInfo.endCursor;
}

const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const days = u.contributionsCollection.contributionCalendar.weeks
  .flatMap(w => w.contributionDays)
  .map(d => ({ date: d.date, count: d.contributionCount, level: LEVEL[d.contributionLevel] ?? 0 }));

const langSizes = new Map();
for (const r of repos) for (const e of r.languages.edges) langSizes.set(e.node.name, (langSizes.get(e.node.name) || 0) + e.size);

const out = {
  fetchedAt: new Date().toISOString(),
  login: u.login,
  stats: {
    commits: u.contributionsCollection.totalCommitContributions, // last 12 months
    pullRequests: u.pullRequests.totalCount,
    issues: u.issues.totalCount,
    stars: repos.reduce((a, r) => a + r.stargazerCount, 0),
    repos: repoTotal,
    followers: u.followers.totalCount,
  },
  calendar: { total: u.contributionsCollection.contributionCalendar.totalContributions, days },
  languages: [...langSizes].map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size),
  repos: repos.map(r => ({ name: r.name, stars: r.stargazerCount, language: r.primaryLanguage?.name || '' })),
};

await mkdir(path.join(HERE, 'data'), { recursive: true });
await writeFile(path.join(HERE, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log(`fetch: saved ${days.length} days, ${repos.length} repos for ${login}.`);
