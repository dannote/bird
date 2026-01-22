// X API v2 Client (official API)
export {
  XApiV2Client,
  resolveCredentials,
  type XApiV2ClientOptions,
  type Tweet,
  type User,
  type Media,
  type ApiResponse,
  type SearchResult,
  type TweetData,
  type GetTweetResult,
  type UserResult,
  type UserData,
} from './x-api-v2-client.js';

// Legacy GraphQL client (deprecated, kept for compatibility)
export {
  type CookieExtractionResult,
  type CookieSource,
  extractCookiesFromChrome,
  extractCookiesFromFirefox,
  extractCookiesFromSafari,
  resolveCredentials as resolveLegacyCredentials,
  type TwitterCookies,
} from './cookies.js';
export { runtimeQueryIds } from './runtime-query-ids.js';
export {
  type CurrentUserResult,
  type FollowingResult,
  type GetTweetResult as LegacyGetTweetResult,
  type SearchResult as LegacySearchResult,
  type TweetData as LegacyTweetData,
  TwitterClient,
  type TwitterClientOptions,
  type TwitterUser,
} from './twitter-client.js';
export type { HomeTimelineFetchOptions } from './twitter-client-home.js';
export type { ExploreTab, NewsFetchOptions, NewsItem, NewsResult } from './twitter-client-news.js';
export type { SearchFetchOptions } from './twitter-client-search.js';
export type { TimelineFetchOptions } from './twitter-client-timelines.js';
export type { TweetFetchOptions } from './twitter-client-tweet-detail.js';
export type {
  AboutAccountProfile,
  AboutAccountResult,
  TweetResult,
  UploadMediaResult,
} from './twitter-client-types.js';
