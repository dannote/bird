#!/usr/bin/env node

/**
 * bird - CLI tool for Twitter/X API v2
 * Uses official X API v2 with OAuth 1.0a and Bearer Token authentication
 */

import { Command } from 'commander';
import { XApiV2Client, resolveCredentials, type TweetData, type UserData } from './lib/x-api-v2-client.js';

const program = new Command();

function getClient(): XApiV2Client {
  const creds = resolveCredentials();
  
  if (!creds.bearerToken && !creds.apiKey) {
    console.error('Error: No credentials found. Set X_BEARER_TOKEN or OAuth 1.0a credentials.');
    process.exit(1);
  }
  
  return new XApiV2Client(creds);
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

function extractTweetId(input: string): string {
  if (input.includes('/')) {
    const match = input.match(/status\/(\d+)/);
    return match ? match[1] : input.split('/').pop()!;
  }
  return input;
}

program
  .name('bird')
  .description('X/Twitter CLI using official API v2')
  .version('2.0.0');

// ==================== READ COMMANDS ====================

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

program
  .command('read <id>')
  .description('Read a tweet by ID or URL')
  .option('--json', 'Output as JSON')
  .action(async (id: string, opts) => {
    const tweetId = extractTweetId(id);
    const client = getClient();
    const result = await client.getTweet(tweetId);

    if (!result.success || !result.tweet) {
      console.error(`Error: ${result.error || 'Tweet not found'}`);
      process.exit(1);
    }

    formatTweet(result.tweet, opts.json);
  });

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

program
  .command('mentions [username]')
  .description('Get mentions of a user (requires OAuth for own mentions)')
  .option('-n, --count <number>', 'Number of results', '10')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string | undefined, opts) => {
    const client = getClient();
    
    let userId: string;
    if (username) {
      const userResult = await client.getUserByUsername(username);
      if (!userResult.success || !userResult.user) {
        console.error(`Error: ${userResult.error || 'User not found'}`);
        process.exit(1);
      }
      userId = userResult.user.id;
    } else {
      const meResult = await client.getMe();
      if (!meResult.success || !meResult.user) {
        console.error(`Error: ${meResult.error || 'Could not get current user. OAuth 1.0a required.'}`);
        process.exit(1);
      }
      userId = meResult.user.id;
    }

    const result = await client.getUserMentions(userId, {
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
        console.log(`\nNext page: bird mentions ${username || ''} --cursor ${result.nextCursor}`);
      }
    }
  });

program
  .command('followers <username>')
  .description('Get followers of a user')
  .option('-n, --count <number>', 'Number of results', '100')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string, opts) => {
    const client = getClient();
    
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

program
  .command('following <username>')
  .description('Get users that a user follows')
  .option('-n, --count <number>', 'Number of results', '100')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string, opts) => {
    const client = getClient();
    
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

program
  .command('list-timeline <listId>')
  .description('Get tweets from a list')
  .option('-n, --count <number>', 'Number of results', '20')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (listId: string, opts) => {
    const cleanListId = listId.includes('/') ? listId.split('/').pop()! : listId;
    const client = getClient();
    
    const result = await client.getListTweets(cleanListId, {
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
        console.log(`\nNext page: bird list-timeline "${cleanListId}" --cursor ${result.nextCursor}`);
      }
    }
  });

program
  .command('home')
  .description('Get home timeline (requires OAuth 1.0a)')
  .option('-n, --count <number>', 'Number of results', '20')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (opts) => {
    const client = getClient();
    
    const result = await client.getHomeTimeline({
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
        console.log(`\nNext page: bird home --cursor ${result.nextCursor}`);
      }
    }
  });

program
  .command('likes [username]')
  .description('Get liked tweets (requires OAuth 1.0a)')
  .option('-n, --count <number>', 'Number of results', '20')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (username: string | undefined, opts) => {
    const client = getClient();
    
    let userId: string;
    if (username) {
      const userResult = await client.getUserByUsername(username);
      if (!userResult.success || !userResult.user) {
        console.error(`Error: ${userResult.error || 'User not found'}`);
        process.exit(1);
      }
      userId = userResult.user.id;
    } else {
      const meResult = await client.getMe();
      if (!meResult.success || !meResult.user) {
        console.error(`Error: ${meResult.error || 'Could not get current user'}`);
        process.exit(1);
      }
      userId = meResult.user.id;
    }

    const result = await client.getLikedTweets(userId, {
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
        console.log(`\nNext page: bird likes ${username || ''} --cursor ${result.nextCursor}`);
      }
    }
  });

program
  .command('bookmarks')
  .description('Get bookmarked tweets (requires OAuth 1.0a)')
  .option('-n, --count <number>', 'Number of results', '20')
  .option('--json', 'Output as JSON')
  .option('--cursor <token>', 'Pagination cursor')
  .action(async (opts) => {
    const client = getClient();
    
    const result = await client.getBookmarks({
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
        console.log(`\nNext page: bird bookmarks --cursor ${result.nextCursor}`);
      }
    }
  });

// ==================== WRITE COMMANDS (require OAuth 1.0a) ====================

program
  .command('tweet <text>')
  .description('Post a new tweet (requires OAuth 1.0a)')
  .option('--reply-to <id>', 'Tweet ID to reply to')
  .option('--quote <id>', 'Tweet ID to quote')
  .action(async (text: string, opts) => {
    const client = getClient();
    
    const result = await client.postTweet(text, {
      replyTo: opts.replyTo ? extractTweetId(opts.replyTo) : undefined,
      quoteTweetId: opts.quote ? extractTweetId(opts.quote) : undefined,
    });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Tweet posted: https://x.com/i/status/${result.tweet?.id}`);
  });

program
  .command('reply <id> <text>')
  .description('Reply to a tweet (requires OAuth 1.0a)')
  .action(async (id: string, text: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.postTweet(text, { replyTo: tweetId });

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Reply posted: https://x.com/i/status/${result.tweet?.id}`);
  });

program
  .command('delete <id>')
  .description('Delete a tweet (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.deleteTweet(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Tweet deleted`);
  });

program
  .command('like <id>')
  .description('Like a tweet (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.likeTweet(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Tweet liked`);
  });

program
  .command('unlike <id>')
  .description('Unlike a tweet (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.unlikeTweet(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Tweet unliked`);
  });

program
  .command('retweet <id>')
  .description('Retweet a tweet (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.retweet(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Retweeted`);
  });

program
  .command('unretweet <id>')
  .description('Remove a retweet (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.unretweet(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Retweet removed`);
  });

program
  .command('bookmark <id>')
  .description('Bookmark a tweet (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.bookmark(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Tweet bookmarked`);
  });

program
  .command('unbookmark <id>')
  .description('Remove a bookmark (requires OAuth 1.0a)')
  .action(async (id: string) => {
    const client = getClient();
    const tweetId = extractTweetId(id);
    
    const result = await client.unbookmark(tweetId);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Bookmark removed`);
  });

program
  .command('follow <username>')
  .description('Follow a user (requires OAuth 1.0a)')
  .action(async (username: string) => {
    const client = getClient();
    
    const userResult = await client.getUserByUsername(username);
    if (!userResult.success || !userResult.user) {
      console.error(`Error: ${userResult.error || 'User not found'}`);
      process.exit(1);
    }

    const result = await client.follow(userResult.user.id);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Now following @${userResult.user.username}`);
  });

program
  .command('unfollow <username>')
  .description('Unfollow a user (requires OAuth 1.0a)')
  .action(async (username: string) => {
    const client = getClient();
    
    const userResult = await client.getUserByUsername(username);
    if (!userResult.success || !userResult.user) {
      console.error(`Error: ${userResult.error || 'User not found'}`);
      process.exit(1);
    }

    const result = await client.unfollow(userResult.user.id);

    if (!result.success) {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }

    console.log(`✅ Unfollowed @${userResult.user.username}`);
  });

// ==================== UTILITY COMMANDS ====================

program
  .command('whoami')
  .description('Show current authenticated user (requires OAuth 1.0a)')
  .option('--json', 'Output as JSON')
  .action(async (opts) => {
    const client = getClient();
    const result = await client.getMe();

    if (!result.success || !result.user) {
      console.error(`Error: ${result.error || 'Could not get current user. OAuth 1.0a required.'}`);
      process.exit(1);
    }

    formatUser(result.user, opts.json);
  });

program
  .command('check')
  .description('Check if credentials are configured')
  .action(() => {
    const creds = resolveCredentials();
    
    console.log('=== X API v2 Credentials ===\n');
    
    if (creds.bearerToken) {
      console.log('✅ Bearer Token (App-Only)');
      console.log(`   X_BEARER_TOKEN: ${creds.bearerToken.slice(0, 20)}...`);
    } else {
      console.log('❌ Bearer Token not set');
    }
    
    console.log();
    
    if (creds.apiKey && creds.apiSecret && creds.accessToken && creds.accessTokenSecret) {
      console.log('✅ OAuth 1.0a (User Context)');
      console.log(`   X_API_KEY: ${creds.apiKey.slice(0, 10)}...`);
      console.log(`   X_API_SECRET: ${creds.apiSecret.slice(0, 10)}...`);
      console.log(`   X_ACCESS_TOKEN: ${creds.accessToken.slice(0, 15)}...`);
      console.log(`   X_ACCESS_TOKEN_SECRET: ${creds.accessTokenSecret.slice(0, 10)}...`);
    } else {
      console.log('❌ OAuth 1.0a credentials incomplete');
      if (!creds.apiKey) console.log('   Missing: X_API_KEY');
      if (!creds.apiSecret) console.log('   Missing: X_API_SECRET');
      if (!creds.accessToken) console.log('   Missing: X_ACCESS_TOKEN');
      if (!creds.accessTokenSecret) console.log('   Missing: X_ACCESS_TOKEN_SECRET');
    }
    
    console.log('\n=== Capabilities ===\n');
    console.log('Bearer Token enables: search, read, user, user-tweets, followers, following');
    console.log('OAuth 1.0a adds: tweet, reply, like, retweet, bookmark, follow, home, whoami, mentions');
  });

program.parse();
