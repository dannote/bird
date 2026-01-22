/**
 * X API v2 Client - Official Twitter/X API v2 implementation
 * Uses Bearer Token (App-Only) authentication for public endpoints
 */

export interface XApiV2ClientOptions {
  bearerToken: string;
  timeoutMs?: number;
}

export interface Tweet {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  conversation_id?: string;
  in_reply_to_user_id?: string;
  referenced_tweets?: Array<{
    type: 'replied_to' | 'quoted' | 'retweeted';
    id: string;
  }>;
  public_metrics?: {
    retweet_count: number;
    reply_count: number;
    like_count: number;
    quote_count: number;
    bookmark_count?: number;
    impression_count?: number;
  };
  attachments?: {
    media_keys?: string[];
    poll_ids?: string[];
  };
  entities?: {
    urls?: Array<{
      start: number;
      end: number;
      url: string;
      expanded_url: string;
      display_url: string;
    }>;
    mentions?: Array<{
      start: number;
      end: number;
      username: string;
      id: string;
    }>;
    hashtags?: Array<{
      start: number;
      end: number;
      tag: string;
    }>;
  };
}

export interface User {
  id: string;
  name: string;
  username: string;
  description?: string;
  profile_image_url?: string;
  created_at?: string;
  public_metrics?: {
    followers_count: number;
    following_count: number;
    tweet_count: number;
    listed_count: number;
  };
  verified?: boolean;
  verified_type?: string;
}

export interface Media {
  media_key: string;
  type: 'photo' | 'video' | 'animated_gif';
  url?: string;
  preview_image_url?: string;
  width?: number;
  height?: number;
  alt_text?: string;
}

export interface ApiResponse<T> {
  data?: T;
  includes?: {
    users?: User[];
    tweets?: Tweet[];
    media?: Media[];
  };
  meta?: {
    result_count?: number;
    newest_id?: string;
    oldest_id?: string;
    next_token?: string;
    previous_token?: string;
  };
  errors?: Array<{
    title: string;
    detail: string;
    type: string;
    status?: number;
  }>;
}

export interface SearchResult {
  success: boolean;
  tweets?: TweetData[];
  nextCursor?: string;
  error?: string;
}

export interface TweetData {
  id: string;
  text: string;
  author: {
    username: string;
    name: string;
  };
  authorId?: string;
  createdAt?: string;
  replyCount?: number;
  retweetCount?: number;
  likeCount?: number;
  quoteCount?: number;
  conversationId?: string;
  inReplyToStatusId?: string;
  quotedTweet?: TweetData;
  media?: Array<{
    type: string;
    url?: string;
    previewUrl?: string;
    altText?: string;
  }>;
}

export interface GetTweetResult {
  success: boolean;
  tweet?: TweetData;
  error?: string;
}

export interface UserResult {
  success: boolean;
  user?: UserData;
  error?: string;
}

export interface UserData {
  id: string;
  username: string;
  name: string;
  description?: string;
  followersCount?: number;
  followingCount?: number;
  tweetCount?: number;
  profileImageUrl?: string;
  createdAt?: string;
  verified?: boolean;
}

const API_BASE = 'https://api.twitter.com/2';

const DEFAULT_TWEET_FIELDS = [
  'id',
  'text',
  'author_id',
  'created_at',
  'conversation_id',
  'in_reply_to_user_id',
  'referenced_tweets',
  'public_metrics',
  'attachments',
  'entities',
].join(',');

const DEFAULT_USER_FIELDS = [
  'id',
  'name',
  'username',
  'description',
  'profile_image_url',
  'created_at',
  'public_metrics',
  'verified',
  'verified_type',
].join(',');

const DEFAULT_MEDIA_FIELDS = ['media_key', 'type', 'url', 'preview_image_url', 'width', 'height', 'alt_text'].join(',');

const DEFAULT_EXPANSIONS = ['author_id', 'referenced_tweets.id', 'attachments.media_keys'].join(',');

export class XApiV2Client {
  private bearerToken: string;
  private timeoutMs?: number;

  constructor(options: XApiV2ClientOptions) {
    if (!options.bearerToken) {
      throw new Error('Bearer token is required');
    }
    this.bearerToken = options.bearerToken;
    this.timeoutMs = options.timeoutMs;
  }

  private getHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.bearerToken}`,
      'Content-Type': 'application/json',
    };
  }

  private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    if (!this.timeoutMs || this.timeoutMs <= 0) {
      return fetch(url, init);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async request<T>(endpoint: string, params?: Record<string, string>): Promise<ApiResponse<T>> {
    const url = new URL(`${API_BASE}${endpoint}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value) url.searchParams.set(key, value);
      }
    }

    const response = await this.fetchWithTimeout(url.toString(), {
      method: 'GET',
      headers: this.getHeaders(),
    });

    if (!response.ok) {
      const text = await response.text();
      try {
        const error = JSON.parse(text);
        return { errors: [{ title: 'HTTP Error', detail: error.detail || text, type: 'http_error', status: response.status }] };
      } catch {
        return { errors: [{ title: 'HTTP Error', detail: text, type: 'http_error', status: response.status }] };
      }
    }

    return response.json() as Promise<ApiResponse<T>>;
  }

  private transformTweet(tweet: Tweet, includes?: ApiResponse<unknown>['includes'], depth = 0): TweetData {
    const author = includes?.users?.find((u) => u.id === tweet.author_id);
    const quotedRef = tweet.referenced_tweets?.find((r) => r.type === 'quoted');
    const repliedRef = tweet.referenced_tweets?.find((r) => r.type === 'replied_to');
    const quotedTweet = quotedRef && depth < 2 ? includes?.tweets?.find((t) => t.id === quotedRef.id) : undefined;

    const mediaKeys = tweet.attachments?.media_keys || [];
    const media = mediaKeys
      .map((key) => includes?.media?.find((m) => m.media_key === key))
      .filter((m): m is Media => m !== undefined)
      .map((m) => ({
        type: m.type,
        url: m.url || m.preview_image_url,
        previewUrl: m.preview_image_url,
        altText: m.alt_text,
      }));

    return {
      id: tweet.id,
      text: tweet.text,
      author: {
        username: author?.username || 'unknown',
        name: author?.name || 'Unknown',
      },
      authorId: tweet.author_id,
      createdAt: tweet.created_at,
      replyCount: tweet.public_metrics?.reply_count,
      retweetCount: tweet.public_metrics?.retweet_count,
      likeCount: tweet.public_metrics?.like_count,
      quoteCount: tweet.public_metrics?.quote_count,
      conversationId: tweet.conversation_id,
      inReplyToStatusId: repliedRef?.id,
      quotedTweet: quotedTweet ? this.transformTweet(quotedTweet, includes, depth + 1) : undefined,
      media: media.length > 0 ? media : undefined,
    };
  }

  private transformUser(user: User): UserData {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      description: user.description,
      followersCount: user.public_metrics?.followers_count,
      followingCount: user.public_metrics?.following_count,
      tweetCount: user.public_metrics?.tweet_count,
      profileImageUrl: user.profile_image_url,
      createdAt: user.created_at,
      verified: user.verified,
    };
  }

  /**
   * Search recent tweets (last 7 days)
   * App-only auth supports this endpoint
   */
  async searchRecentTweets(
    query: string,
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken } = options;

    const params: Record<string, string> = {
      query,
      max_results: String(Math.min(Math.max(maxResults, 10), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (nextToken) {
      params.next_token = nextToken;
    }

    const response = await this.request<Tweet[]>('/tweets/search/recent', params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));

    return {
      success: true,
      tweets,
      nextCursor: response.meta?.next_token,
    };
  }

  /**
   * Get a single tweet by ID
   */
  async getTweet(tweetId: string): Promise<GetTweetResult> {
    const params: Record<string, string> = {
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    const response = await this.request<Tweet>(`/tweets/${tweetId}`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    if (!response.data) {
      return {
        success: false,
        error: 'Tweet not found',
      };
    }

    return {
      success: true,
      tweet: this.transformTweet(response.data, response.includes),
    };
  }

  /**
   * Get multiple tweets by IDs (up to 100)
   */
  async getTweets(tweetIds: string[]): Promise<{ success: boolean; tweets?: TweetData[]; error?: string }> {
    if (tweetIds.length === 0) {
      return { success: true, tweets: [] };
    }

    if (tweetIds.length > 100) {
      return { success: false, error: 'Maximum 100 tweet IDs allowed' };
    }

    const params: Record<string, string> = {
      ids: tweetIds.join(','),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    const response = await this.request<Tweet[]>('/tweets', params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));

    return { success: true, tweets };
  }

  /**
   * Get user by username
   */
  async getUserByUsername(username: string): Promise<UserResult> {
    const cleanUsername = username.replace(/^@/, '');

    const params: Record<string, string> = {
      'user.fields': DEFAULT_USER_FIELDS,
    };

    const response = await this.request<User>(`/users/by/username/${cleanUsername}`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    if (!response.data) {
      return {
        success: false,
        error: 'User not found',
      };
    }

    return {
      success: true,
      user: this.transformUser(response.data),
    };
  }

  /**
   * Get user by ID
   */
  async getUserById(userId: string): Promise<UserResult> {
    const params: Record<string, string> = {
      'user.fields': DEFAULT_USER_FIELDS,
    };

    const response = await this.request<User>(`/users/${userId}`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    if (!response.data) {
      return {
        success: false,
        error: 'User not found',
      };
    }

    return {
      success: true,
      user: this.transformUser(response.data),
    };
  }

  /**
   * Get user's tweets (timeline)
   * Note: Requires user context for private accounts
   */
  async getUserTweets(
    userId: string,
    options: { maxResults?: number; nextToken?: string; excludeReplies?: boolean; excludeRetweets?: boolean } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken, excludeReplies = false, excludeRetweets = false } = options;

    const excludes: string[] = [];
    if (excludeReplies) excludes.push('replies');
    if (excludeRetweets) excludes.push('retweets');

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 5), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (excludes.length > 0) {
      params.exclude = excludes.join(',');
    }

    if (nextToken) {
      params.pagination_token = nextToken;
    }

    const response = await this.request<Tweet[]>(`/users/${userId}/tweets`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));

    return {
      success: true,
      tweets,
      nextCursor: response.meta?.next_token,
    };
  }

  /**
   * Get tweets mentioning a user
   */
  async getUserMentions(
    userId: string,
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken } = options;

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 5), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (nextToken) {
      params.pagination_token = nextToken;
    }

    const response = await this.request<Tweet[]>(`/users/${userId}/mentions`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));

    return {
      success: true,
      tweets,
      nextCursor: response.meta?.next_token,
    };
  }

  /**
   * Get user's followers
   */
  async getFollowers(
    userId: string,
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<{ success: boolean; users?: UserData[]; nextCursor?: string; error?: string }> {
    const { maxResults = 100, nextToken } = options;

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 1), 1000)),
      'user.fields': DEFAULT_USER_FIELDS,
    };

    if (nextToken) {
      params.pagination_token = nextToken;
    }

    const response = await this.request<User[]>(`/users/${userId}/followers`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    const users = (response.data || []).map((u) => this.transformUser(u));

    return {
      success: true,
      users,
      nextCursor: response.meta?.next_token,
    };
  }

  /**
   * Get users that a user is following
   */
  async getFollowing(
    userId: string,
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<{ success: boolean; users?: UserData[]; nextCursor?: string; error?: string }> {
    const { maxResults = 100, nextToken } = options;

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 1), 1000)),
      'user.fields': DEFAULT_USER_FIELDS,
    };

    if (nextToken) {
      params.pagination_token = nextToken;
    }

    const response = await this.request<User[]>(`/users/${userId}/following`, params);

    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        error: response.errors.map((e) => e.detail).join(', '),
      };
    }

    const users = (response.data || []).map((u) => this.transformUser(u));

    return {
      success: true,
      users,
      nextCursor: response.meta?.next_token,
    };
  }
}

/**
 * Resolve credentials from environment
 */
export function resolveCredentials(): { bearerToken?: string } {
  return {
    bearerToken: process.env.X_BEARER_TOKEN || process.env.TWITTER_BEARER_TOKEN,
  };
}
