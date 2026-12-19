import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const configPath = resolve(here, 'config.json');
const outputPath = resolve(here, 'data/github.json');

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set. Skipping GitHub data fetch; the renderer will use clearly labelled sample data.');
  process.exit(0);
}

const config = JSON.parse(await readFile(configPath, 'utf8'));
const login = String(config.githubUsername || '').trim();
if (!login || login === 'YOUR_GITHUB_USERNAME') {
  console.log('Set githubUsername in profile/config.json before fetching. No error; leaving sample data available.');
  process.exit(0);
}

const now = new Date();
const from = new Date(now);
from.setUTCFullYear(from.getUTCFullYear() - 1);
const query = /* GraphQL */ `
  query ProfileData($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      name
      createdAt
      followers { totalCount }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { contributionCount date weekday }
          }
        }
      }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: UPDATED_AT, direction: DESC }) {
        totalCount
        nodes {
          name
          description
          url
          stargazerCount
          primaryLanguage { name color }
          languages(first: 20, orderBy: SIZE) {
            edges { size node { name color } }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    'authorization': `Bearer ${token}`,
    'content-type': 'application/json',
    'user-agent': 'github-square-profile-cards'
  },
  body: JSON.stringify({ query, variables: { login, from: from.toISOString(), to: now.toISOString() } })
});

if (!response.ok) {
  const body = await response.text();
  throw new Error(`GitHub GraphQL request failed (${response.status}): ${body.slice(0, 500)}`);
}

const payload = await response.json();
if (payload.errors?.length) {
  throw new Error(`GitHub GraphQL error: ${payload.errors.map((item) => item.message).join('; ')}`);
}
const user = payload.data?.user;
if (!user) throw new Error(`GitHub user "${login}" was not found or is not public.`);

const collection = user.contributionsCollection;
const calendar = collection.contributionCalendar;
const days = calendar.weeks.flatMap((week) => week.contributionDays)
  .sort((a, b) => a.date.localeCompare(b.date));

function streaks(items) {
  let longest = { count: 0, start: null, end: null };
  let run = null;
  for (const day of items) {
    if (day.contributionCount > 0) {
      if (!run) run = { count: 0, start: day.date, end: day.date };
      run.count += 1;
      run.end = day.date;
      if (run.count > longest.count) longest = { ...run };
    } else {
      run = null;
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const latestActive = [...items].reverse().find((day) => day.contributionCount > 0);
  let current = { count: 0, start: null, end: null };
  if (latestActive) {
    const daysSinceActive = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${latestActive.date}T00:00:00Z`)) / 86400000);
    if (daysSinceActive <= 1) {
      const activeDates = new Set(items.filter((day) => day.contributionCount > 0).map((day) => day.date));
      let cursor = new Date(`${latestActive.date}T00:00:00Z`);
      current.end = latestActive.date;
      while (activeDates.has(cursor.toISOString().slice(0, 10))) {
        current.count += 1;
        current.start = cursor.toISOString().slice(0, 10);
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      }
    }
  }
  return { current, longest };
}

const { current, longest } = streaks(days);
const languageTotals = new Map();
let totalLanguageBytes = 0;
for (const repo of user.repositories.nodes) {
  for (const edge of repo.languages.edges) {
    const currentValue = languageTotals.get(edge.node.name) || { size: 0, color: edge.node.color };
    currentValue.size += edge.size;
    languageTotals.set(edge.node.name, currentValue);
    totalLanguageBytes += edge.size;
  }
}
const languages = [...languageTotals.entries()]
  .map(([name, value]) => ({
    name,
    size: value.size,
    percent: totalLanguageBytes ? (value.size / totalLanguageBytes) * 100 : 0,
    color: value.color || '#8B6F68'
  }))
  .sort((a, b) => b.size - a.size);

const repos = user.repositories.nodes.map((repo) => ({
  name: repo.name,
  description: repo.description || '',
  url: repo.url,
  stars: repo.stargazerCount,
  language: repo.primaryLanguage?.name || 'Other',
  languageColor: repo.primaryLanguage?.color || '#8B6F68'
}));
const totalStars = user.repositories.nodes.reduce((sum, repo) => sum + repo.stargazerCount, 0);

const data = {
  fetchedAt: now.toISOString(),
  source: 'github-graphql',
  login: user.login,
  name: user.name,
  createdAt: user.createdAt,
  followers: user.followers.totalCount,
  metrics: {
    commits: collection.totalCommitContributions,
    pullRequests: collection.totalPullRequestContributions,
    issues: collection.totalIssueContributions,
    stars: totalStars,
    repositories: user.repositories.totalCount
  },
  contributions: {
    total: calendar.totalContributions,
    weeks: calendar.weeks,
    days,
    currentStreak: current,
    longestStreak: longest
  },
  languages,
  repos
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Fetched public GitHub data for @${user.login} → ${outputPath}`);
