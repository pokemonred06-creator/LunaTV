import { AdminConfig } from './admin.types';

// 播放记录数据结构
export interface PlayRecord {
  title: string;
  source_name: string;
  cover: string;
  year: string;
  index: number; // 第几集
  total_episodes: number; // 总集数
  play_time: number; // 播放进度（秒）
  total_time: number; // 总进度（秒）
  save_time: number; // 记录保存时间（时间戳）
  search_title: string; // 搜索时使用的标题
  category?: string; // 视频分类
}

// 收藏数据结构
export interface Favorite {
  source_name: string;
  total_episodes: number; // 总集数
  title: string;
  year: string;
  cover: string;
  save_time: number; // 记录保存时间（时间戳）
  search_title: string; // 搜索时使用的标题
  origin?: 'vod' | 'live';
}

// 搜索结果数据结构
export interface SearchResult {
  is_short_drama?: boolean;
  episode_subtitles?: string[];
  episode_count?: number;
  id: string;
  title: string;
  poster: string;
  episodes: string[];
  episodes_titles: string[];
  source: string;
  source_name: string;
  class?: string;
  year: string;
  desc?: string;
  type_name?: string;
  douban_id?: number;
  season_index?: number;
  is_multi_season?: boolean;
}

// Official Hongguo same-series catalog. Availability is not inferred from titles
// or trailer URLs, and these entries do not contain resolved playback media.
export interface HongguoSeason {
  id: string;
  source: string;
  title: string;
  poster: string;
  label: string;
  subtitle: string;
  season_index?: number;
  episode_count: number;
  playable: boolean;
  upcoming: boolean;
  is_current: boolean;
}

export interface HongguoSeasonCatalog {
  current_series_id: string;
  items: HongguoSeason[];
}

// 豆瓣数据结构
export interface DoubanItem {
  id: string;
  title: string;
  poster: string;
  rate: string;
  year: string;
}

export interface DoubanResult {
  code: number;
  message: string;
  list: DoubanItem[];
}

// 跳过片头片尾配置数据结构
export interface SkipConfig {
  enable: boolean; // 是否启用跳过片头片尾
  intro_time: number; // 片头时间（秒）
  outro_time: number; // 片尾时间（秒）
}

// --- Storage Interfaces ---

/**
 * Base Storage Interface
 * Contains core user data: Play Records, Favorites, User Auth, Search History.
 * Must be implemented by all storage adapters.
 */
export interface IStorage {
  // 播放记录
  getPlayRecord(userName: string, key: string): Promise<PlayRecord | null>;
  setPlayRecord(
    userName: string,
    key: string,
    record: PlayRecord,
  ): Promise<void>;
  getAllPlayRecords(userName: string): Promise<{ [key: string]: PlayRecord }>;
  deletePlayRecord(userName: string, key: string): Promise<void>;

  // 收藏
  getFavorite(userName: string, key: string): Promise<Favorite | null>;
  setFavorite(userName: string, key: string, favorite: Favorite): Promise<void>;
  getAllFavorites(userName: string): Promise<{ [key: string]: Favorite }>;
  deleteFavorite(userName: string, key: string): Promise<void>;

  // 用户认证 (Basic Auth)
  registerUser(userName: string, password: string): Promise<void>;
  verifyUser(userName: string, password: string): Promise<boolean>;
  checkUserExist(userName: string): Promise<boolean>;
  changePassword(userName: string, newPassword: string): Promise<void>;
  deleteUser(userName: string): Promise<void>;

  // 搜索历史
  getSearchHistory(userName: string): Promise<string[]>;
  addSearchHistory(userName: string, keyword: string): Promise<void>;
  deleteSearchHistory(userName: string, keyword?: string): Promise<void>;
}

/**
 * Admin Storage Interface
 * Contains Admin Configuration and User List management.
 */
export interface IAdminStorage<T = AdminConfig> {
  getAdminConfig(): Promise<T | null>;
  setAdminConfig(config: T): Promise<void>;
  getAllUsers(): Promise<string[]>;
}

/**
 * Skip Config Storage Interface
 * Manages intro/outro skip settings.
 */
export interface ISkipStorage {
  getSkipConfig(
    userName: string,
    source: string,
    id: string,
  ): Promise<SkipConfig | null>;
  setSkipConfig(
    userName: string,
    source: string,
    id: string,
    config: SkipConfig,
  ): Promise<void>;
  deleteSkipConfig(userName: string, source: string, id: string): Promise<void>;
  getAllSkipConfigs(userName: string): Promise<{ [key: string]: SkipConfig }>;
}

/**
 * Cache Storage Interface
 * General purpose cache and data clearing.
 */
export interface ICacheStorage {
  clearAllData(): Promise<void>;
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttl?: number): Promise<void>;
}

/**
 * Compound Interface for Storage Adapters
 * Allows an adapter to implement some or all optional capabilities.
 */
export type WithCapabilities<T> = IStorage &
  Partial<IAdminStorage<T>> &
  Partial<ISkipStorage> &
  Partial<ICacheStorage>;
