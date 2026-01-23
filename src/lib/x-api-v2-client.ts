/**
 * X API v2 Client - Official Twitter/X API v2 implementation
 * Supports both App-Only (Bearer Token) and User Context (OAuth 1.0a) authentication
 */

import OAuth from 'oauth-1.0a';
import crypto from 'node:crypto';

export interface XApiV2ClientOptions {
  bearerToken?: string;
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  accessTokenSecret?: string;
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

export interface PostTweetResult {
  success: boolean;
  tweet?: { id: string; text: string };
  error?: string;
}

export interface MutationResult {
  success: boolean;
  error?: string;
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
  private bearerToken?: string;
  private oauth?: OAuth;
  private accessToken?: { key: string; secret: string };
  private timeoutMs?: number;
  private cachedUserId?: string;

  constructor(options: XApiV2ClientOptions) {
    if (!options.bearerToken && !(options.apiKey && options.apiSecret && options.accessToken && options.accessTokenSecret)) {
      throw new Error('Either bearerToken or OAuth 1.0a credentials (apiKey, apiSecret, accessToken, accessTokenSecret) are required');
    }
    
    this.bearerToken = options.bearerToken;
    this.timeoutMs = options.timeoutMs;

    if (options.apiKey && options.apiSecret) {
      this.oauth = new OAuth({
        consumer: { key: options.apiKey, secret: options.apiSecret },
        signature_method: 'HMAC-SHA1',
        hash_function(baseString, key) {
          return crypto.createHmac('sha1', key).update(baseString).digest('base64');
        },
      });
      
      if (options.accessToken && options.accessTokenSecret) {
        this.accessToken = { key: options.accessToken, secret: options.accessTokenSecret };
      }
    }
  }

  private hasUserContext(): boolean {
    return !!(this.oauth && this.accessToken);
  }

  private getAuthHeaders(url: string, method: string): Record<string, string> {
    if (this.oauth && this.accessToken) {
      const authHeader = this.oauth.toHeader(
        this.oauth.authorize({ url, method }, this.accessToken)
      );
      return { Authorization: authHeader.Authorization };
    }
    
    if (this.bearerToken) {
      return { Authorization: `Bearer ${this.bearerToken}` };
    }
    
    throw new Error('No authentication configured');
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

  private async request<T>(
    endpoint: string, 
    params?: Record<string, string>,
    options: { method?: string; body?: unknown; requireUserContext?: boolean } = {}
  ): Promise<ApiResponse<T>> {
    const { method = 'GET', body, requireUserContext = false } = options;
    
    if (requireUserContext && !this.hasUserContext()) {
      return { errors: [{ title: 'Auth Error', detail: 'This endpoint requires OAuth 1.0a User Context', type: 'auth_error' }] };
    }

    const url = new URL(`${API_BASE}${endpoint}`);
    if (params && method === 'GET') {
      for (const [key, value] of Object.entries(params)) {
        if (value) url.searchParams.set(key, value);
      }
    }

    const headers: Record<string, string> = {
      ...this.getAuthHeaders(url.toString(), method),
      'Content-Type': 'application/json',
    };

    const response = await this.fetchWithTimeout(url.toString(), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      try {
        const error = JSON.parse(text);
        return { errors: [{ title: 'HTTP Error', detail: error.detail || error.error || text, type: 'http_error', status: response.status }] };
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

  private hasCriticalError(response: ApiResponse<unknown>): boolean {
    if (!response.errors || response.errors.length === 0) return false;
    if (response.data) return false;
    return response.errors.some(e => !e.detail?.includes('Could not find'));
  }

  private getErrorMessage(response: ApiResponse<unknown>): string {
    return response.errors?.map((e) => e.detail).join(', ') || 'Unknown error';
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

  // ==================== READ OPERATIONS ====================

  /**
   * Search recent tweets (last 7 days)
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

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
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

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    if (!response.data) {
      return { success: false, error: 'Tweet not found' };
    }

    return { success: true, tweet: this.transformTweet(response.data, response.includes) };
  }

  /**
   * Get multiple tweets by IDs (up to 100)
   */
  async getTweets(tweetIds: string[]): Promise<{ success: boolean; tweets?: TweetData[]; error?: string }> {
    if (tweetIds.length === 0) return { success: true, tweets: [] };
    if (tweetIds.length > 100) return { success: false, error: 'Maximum 100 tweet IDs allowed' };

    const params: Record<string, string> = {
      ids: tweetIds.join(','),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    const response = await this.request<Tweet[]>('/tweets', params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets };
  }

  /**
   * Get user by username
   */
  async getUserByUsername(username: string): Promise<UserResult> {
    const cleanUsername = username.replace(/^@/, '');
    const params: Record<string, string> = { 'user.fields': DEFAULT_USER_FIELDS };
    const response = await this.request<User>(`/users/by/username/${cleanUsername}`, params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    if (!response.data) return { success: false, error: 'User not found' };
    return { success: true, user: this.transformUser(response.data) };
  }

  /**
   * Get user by ID
   */
  async getUserById(userId: string): Promise<UserResult> {
    const params: Record<string, string> = { 'user.fields': DEFAULT_USER_FIELDS };
    const response = await this.request<User>(`/users/${userId}`, params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    if (!response.data) return { success: false, error: 'User not found' };
    return { success: true, user: this.transformUser(response.data) };
  }

  /**
   * Get current authenticated user (requires User Context)
   */
  async getMe(): Promise<UserResult> {
    const params: Record<string, string> = { 'user.fields': DEFAULT_USER_FIELDS };
    const response = await this.request<User>('/users/me', params, { requireUserContext: true });

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    if (!response.data) return { success: false, error: 'User not found' };
    
    this.cachedUserId = response.data.id;
    return { success: true, user: this.transformUser(response.data) };
  }

  /**
   * Get user's tweets (timeline)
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

    if (excludes.length > 0) params.exclude = excludes.join(',');
    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<Tweet[]>(`/users/${userId}/tweets`, params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
  }

  /**
   * Get tweets mentioning a user (requires User Context for own mentions)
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

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<Tweet[]>(`/users/${userId}/mentions`, params, { requireUserContext: true });

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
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

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<User[]>(`/users/${userId}/followers`, params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const users = (response.data || []).map((u) => this.transformUser(u));
    return { success: true, users, nextCursor: response.meta?.next_token };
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

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<User[]>(`/users/${userId}/following`, params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const users = (response.data || []).map((u) => this.transformUser(u));
    return { success: true, users, nextCursor: response.meta?.next_token };
  }

  /**
   * Get tweets from a list
   */
  async getListTweets(
    listId: string,
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken } = options;

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 1), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<Tweet[]>(`/lists/${listId}/tweets`, params);

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
  }

  /**
   * Get reverse chronological home timeline (requires User Context)
   */
  async getHomeTimeline(
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken } = options;

    // Get user ID if not cached
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success || !meResult.user) {
        return { success: false, error: meResult.error || 'Could not get current user' };
      }
    }

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 1), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<Tweet[]>(
      `/users/${this.cachedUserId}/reverse_chronological_timeline`,
      params,
      { requireUserContext: true }
    );

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
  }

  /**
   * Get user's liked tweets (requires User Context)
   */
  async getLikedTweets(
    userId: string,
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken } = options;

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 10), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<Tweet[]>(`/users/${userId}/liked_tweets`, params, { requireUserContext: true });

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
  }

  /**
   * Get user's bookmarks (requires User Context)
   */
  async getBookmarks(
    options: { maxResults?: number; nextToken?: string } = {},
  ): Promise<SearchResult> {
    const { maxResults = 10, nextToken } = options;

    // Get user ID if not cached
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success || !meResult.user) {
        return { success: false, error: meResult.error || 'Could not get current user' };
      }
    }

    const params: Record<string, string> = {
      max_results: String(Math.min(Math.max(maxResults, 1), 100)),
      'tweet.fields': DEFAULT_TWEET_FIELDS,
      'user.fields': DEFAULT_USER_FIELDS,
      'media.fields': DEFAULT_MEDIA_FIELDS,
      expansions: DEFAULT_EXPANSIONS,
    };

    if (nextToken) params.pagination_token = nextToken;

    const response = await this.request<Tweet[]>(
      `/users/${this.cachedUserId}/bookmarks`,
      params,
      { requireUserContext: true }
    );

    if (this.hasCriticalError(response)) {
      return { success: false, error: this.getErrorMessage(response) };
    }

    const tweets = (response.data || []).map((t) => this.transformTweet(t, response.includes));
    return { success: true, tweets, nextCursor: response.meta?.next_token };
  }

  // ==================== WRITE OPERATIONS (require User Context) ====================

  /**
   * Post a new tweet
   */
  async postTweet(text: string, options: { replyTo?: string; quoteTweetId?: string } = {}): Promise<PostTweetResult> {
    const body: Record<string, unknown> = { text };
    
    if (options.replyTo) {
      body.reply = { in_reply_to_tweet_id: options.replyTo };
    }
    
    if (options.quoteTweetId) {
      body.quote_tweet_id = options.quoteTweetId;
    }

    const response = await this.request<{ id: string; text: string }>(
      '/tweets',
      undefined,
      { method: 'POST', body, requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    if (!response.data) {
      return { success: false, error: 'Failed to create tweet' };
    }

    return { success: true, tweet: response.data };
  }

  /**
   * Delete a tweet
   */
  async deleteTweet(tweetId: string): Promise<MutationResult> {
    const response = await this.request<{ deleted: boolean }>(
      `/tweets/${tweetId}`,
      undefined,
      { method: 'DELETE', requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: response.data?.deleted ?? false };
  }

  /**
   * Like a tweet
   */
  async likeTweet(tweetId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ liked: boolean }>(
      `/users/${this.cachedUserId}/likes`,
      undefined,
      { method: 'POST', body: { tweet_id: tweetId }, requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: response.data?.liked ?? false };
  }

  /**
   * Unlike a tweet
   */
  async unlikeTweet(tweetId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ liked: boolean }>(
      `/users/${this.cachedUserId}/likes/${tweetId}`,
      undefined,
      { method: 'DELETE', requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: !(response.data?.liked ?? true) };
  }

  /**
   * Retweet a tweet
   */
  async retweet(tweetId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ retweeted: boolean }>(
      `/users/${this.cachedUserId}/retweets`,
      undefined,
      { method: 'POST', body: { tweet_id: tweetId }, requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: response.data?.retweeted ?? false };
  }

  /**
   * Remove a retweet
   */
  async unretweet(tweetId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ retweeted: boolean }>(
      `/users/${this.cachedUserId}/retweets/${tweetId}`,
      undefined,
      { method: 'DELETE', requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: !(response.data?.retweeted ?? true) };
  }

  /**
   * Bookmark a tweet
   */
  async bookmark(tweetId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ bookmarked: boolean }>(
      `/users/${this.cachedUserId}/bookmarks`,
      undefined,
      { method: 'POST', body: { tweet_id: tweetId }, requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: response.data?.bookmarked ?? false };
  }

  /**
   * Remove a bookmark
   */
  async unbookmark(tweetId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ bookmarked: boolean }>(
      `/users/${this.cachedUserId}/bookmarks/${tweetId}`,
      undefined,
      { method: 'DELETE', requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: !(response.data?.bookmarked ?? true) };
  }

  /**
   * Follow a user
   */
  async follow(targetUserId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ following: boolean; pending_follow: boolean }>(
      `/users/${this.cachedUserId}/following`,
      undefined,
      { method: 'POST', body: { target_user_id: targetUserId }, requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: response.data?.following ?? response.data?.pending_follow ?? false };
  }

  /**
   * Unfollow a user
   */
  async unfollow(targetUserId: string): Promise<MutationResult> {
    if (!this.cachedUserId) {
      const meResult = await this.getMe();
      if (!meResult.success) return { success: false, error: meResult.error };
    }

    const response = await this.request<{ following: boolean }>(
      `/users/${this.cachedUserId}/following/${targetUserId}`,
      undefined,
      { method: 'DELETE', requireUserContext: true }
    );

    if (response.errors && response.errors.length > 0) {
      return { success: false, error: response.errors.map((e) => e.detail).join(', ') };
    }

    return { success: !(response.data?.following ?? true) };
  }
}

/**
 * Resolve credentials from environment
 */
export function resolveCredentials(): {
  bearerToken?: string;
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  accessTokenSecret?: string;
} {
  return {
    bearerToken: process.env.X_BEARER_TOKEN || process.env.TWITTER_BEARER_TOKEN,
    apiKey: process.env.X_API_KEY || process.env.TWITTER_API_KEY,
    apiSecret: process.env.X_API_SECRET || process.env.TWITTER_API_SECRET,
    accessToken: process.env.X_ACCESS_TOKEN || process.env.TWITTER_ACCESS_TOKEN,
    accessTokenSecret: process.env.X_ACCESS_TOKEN_SECRET || process.env.TWITTER_ACCESS_TOKEN_SECRET,
  };
}
