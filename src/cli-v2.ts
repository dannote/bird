#!/usr/bin/env node

/**
 * bird - CLI tool for Twitter/X API v2
 * Uses official X API v2 with Bearer Token authentication
 */

import { Command } from 'commander';
import { XApiV2Client, resolveCredentials, type TweetData, type UserData } from './lib/x-api-v2-client.js';

const program = new Command();

function getClient(): XApiV2Client {
  const { bearerToken } = resolveCredentials();
  if (!bearerToken) {
    console.error('Error: X_BEARER_TOKEN environment variable not set');
    process.exit(1);
  }
  return new XApiV2Client({ bearerToken });
}

function formatTweet(tweet: TweetData, json = false): void {
  if (json) {
    console.log(JSON.stringify(tweet, null, 2));
    return;
  }
  console.log(`@${tweet.author.username} (${tweet.author.name})`);
  console.log(tweet.text);
  console.log(`❤️ ${tweet.likeCount || 0}  🔁 ${tweet.retweetCount || 0}  💬 ${tweet.replyCount || 0}`);
  if (tweet.createdAt) {
    console.log(`📅 ${new Date(tweet.createdAt).toLocaleString()}`);
  }
}

function formatUser(user: UserData, json = false): void {
  if (json) {
    console.log(JSON.stringify(user, null, 2));
    return;
  }
  console.log(`@${user.username} (${user.name})`);
  if (user.description) console.log(user.description);
  console.log(`👥 ${user.followersCount?.toLocaleString() || 0} followers · ${user.followingCount?.toLocaleString() || 0} following · ${user.tweetCount?.toLocaleString() || 0} tweets`);
  if (user.createdAt) {
    console.log(`📅 Joined ${new Date(user.createdAt).toLocaleDateString()}`);
  }
}

program
  .name('bird')
  .description('X/Twitter CLI using official API v2')
  .version('2.0.0');

// Search command
program
  .command('search <query>')
  .description('Search recent tweets (last 7 days)')
  .option('-n, --count <number>', 'Number of results', '10')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (query: string, opts) => {
    const client = getClient();
    const result = await client.searchRecentTweets(query, {
      maxResults: parseInt(opts.count, 10),
      nextToken: opts.cursor,
    });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    if (opts.json) {
      console.log(JSON.stringify({ tweets: result.tweets, nextCursor: result.nextCursor }, null, 2));
    } else {
      for (const tweet of result.tweets || []) {
        formatTweet(tweet);
        console.log('---');
      }
      if (result.nextCursor) {
        console.log(`\nNext page: bird search "${query}" --cursor ${result.nextCursor}`);
      }
    }
  });

// Read command
program
  .command('read <id>')
  .description('Read a tweet by ID')
  .option('--json', 'Output as JSON')
  .action(async (id: string, opts) => {
    const tweetId = id.includes('/') ? id.split('/').pop()! : id;
    const client = getClient();
    const result = await client.getTweet(tweetId);

    if (!result.success || !result.tweet) {
      console.error(`Error: ${result.error || 'Tweet not found'}`);
      process.exit(1);
    }

    formatTweet(result.tweet, opts.json);
  });

// User command
program
  .command('user <username>')
  .description('Get user profile')
  .option('--json', 'Output as JSON')
  .action(async (username: string, opts) => {
    const client = getClient();
    const result = await client.getUserByUsername(username);

    if (!result.success || !result.user) {
      console.error(`Error: ${result.error || 'User not found'}`);
      process.exit(1);
    }

    formatUser(result.user, opts.json);
  });

// User tweets command
program
  .command('user-tweets <username>')
  .description('Get tweets from a user')
  .option('-n, --count <number>', 'Number of results', '10')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .option('--no-replies', 'Exclude replies')
  .option('--no-retweets', 'Exclude retweets')
  .action(async (username: string, opts) => {
    const client = getClient();
    
    // First get user ID
    const userResult = await client.getUserByUsername(username);
    if (!userResult.success || !userResult.user) {
      console.error(`Error: ${userResult.error || 'User not found'}`);
      process.exit(1);
    }

    const result = await client.getUserTweets(userResult.user.id, {
      maxResults: parseInt(opts.count, 10),
      nextToken: opts.cursor,
      excludeReplies: opts.replies === false,
      excludeRetweets: opts.retweets === false,
    });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    if (opts.json) {
      console.log(JSON.stringify({ tweets: result.tweets, nextCursor: result.nextCursor }, null, 2));
    } else {
      for (const tweet of result.tweets || []) {
        formatTweet(tweet);
        console.log('---');
      }
      if (result.nextCursor) {
        console.log(`\nNext page: bird user-tweets "${username}" --cursor ${result.nextCursor}`);
      }
    }
  });

// Mentions command
program
  .command('mentions <username>')
  .description('Get mentions of a user')
  .option('-n, --count <number>', 'Number of results', '10')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string, opts) => {
    const client = getClient();
    
    // First get user ID
    const userResult = await client.getUserByUsername(username);
    if (!userResult.success || !userResult.user) {
      console.error(`Error: ${userResult.error || 'User not found'}`);
      process.exit(1);
    }

    const result = await client.getUserMentions(userResult.user.id, {
      maxResults: parseInt(opts.count, 10),
      nextToken: opts.cursor,
    });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    if (opts.json) {
      console.log(JSON.stringify({ tweets: result.tweets, nextCursor: result.nextCursor }, null, 2));
    } else {
      for (const tweet of result.tweets || []) {
        formatTweet(tweet);
        console.log('---');
      }
      if (result.nextCursor) {
        console.log(`\nNext page: bird mentions "${username}" --cursor ${result.nextCursor}`);
      }
    }
  });

// Followers command
program
  .command('followers <username>')
  .description('Get followers of a user')
  .option('-n, --count <number>', 'Number of results', '100')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string, opts) => {
    const client = getClient();
    
    // First get user ID
    const userResult = await client.getUserByUsername(username);
    if (!userResult.success || !userResult.user) {
      console.error(`Error: ${userResult.error || 'User not found'}`);
      process.exit(1);
    }

    const result = await client.getFollowers(userResult.user.id, {
      maxResults: parseInt(opts.count, 10),
      nextToken: opts.cursor,
    });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    if (opts.json) {
      console.log(JSON.stringify({ users: result.users, nextCursor: result.nextCursor }, null, 2));
    } else {
      for (const user of result.users || []) {
        console.log(`@${user.username} (${user.name}) - ${user.followersCount?.toLocaleString() || 0} followers`);
      }
      if (result.nextCursor) {
        console.log(`\nNext page: bird followers "${username}" --cursor ${result.nextCursor}`);
      }
    }
  });

// Following command
program
  .command('following <username>')
  .description('Get users that a user follows')
  .option('-n, --count <number>', 'Number of results', '100')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string, opts) => {
    const client = getClient();
    
    // First get user ID
    const userResult = await client.getUserByUsername(username);
    if (!userResult.success || !userResult.user) {
      console.error(`Error: ${userResult.error || 'User not found'}`);
      process.exit(1);
    }

    const result = await client.getFollowing(userResult.user.id, {
      maxResults: parseInt(opts.count, 10),
      nextToken: opts.cursor,
    });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    if (opts.json) {
      console.log(JSON.stringify({ users: result.users, nextCursor: result.nextCursor }, null, 2));
    } else {
      for (const user of result.users || []) {
        console.log(`@${user.username} (${user.name}) - ${user.followersCount?.toLocaleString() || 0} followers`);
      }
      if (result.nextCursor) {
        console.log(`\nNext page: bird following "${username}" --cursor ${result.nextCursor}`);
      }
    }
  });

// Check credentials
program
  .command('check')
  .description('Check if credentials are configured')
  .action(() => {
    const { bearerToken } = resolveCredentials();
    if (bearerToken) {
      console.log('✅ X_BEARER_TOKEN is configured');
      console.log(`   Token starts with: ${bearerToken.slice(0, 20)}...`);
    } else {
      console.log('❌ X_BEARER_TOKEN is not set');
      console.log('   Set it via: export X_BEARER_TOKEN="your-token"');
    }
  });

program.parse();
