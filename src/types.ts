/**
 * FTP Connection Profile Interface
 */
export interface FtpProfile {
    name: string;
    host: string;
    port: number;
    username: string;
    // Password stored in SecretStorage, not here
    remotePath: string;
    protocol: 'ftp' | 'ftps';
    passive: boolean;
    autoConnect: boolean;
    context?: string;
}

/**
 * FTP File/Folder item for tree view
 */
export interface FtpFileItem {
    name: string;
    path: string;
    type: 'file' | 'folder';
    size: number;
    modifiedDate: Date;
    permissions?: string;
}

/**
 * Transfer queue item
 */
export interface TransferItem {
    id: string;
    type: 'upload' | 'download';
    localPath: string;
    remotePath: string;
    status: 'pending' | 'transferring' | 'completed' | 'failed' | 'paused';
    progress: number;
    size: number;
    transferredBytes: number;
    startTime?: Date;
    endTime?: Date;
    error?: string;
    retryCount: number;
    profile?: FtpProfile;
}

/**
 * Sync comparison result
 */
export interface SyncItem {
    localPath: string;
    remotePath: string;
    action: 'upload' | 'download' | 'delete-local' | 'delete-remote' | 'conflict';
    localModified?: Date;
    remoteModified?: Date;
    localSize?: number;
    remoteSize?: number;
}

/**
 * Transfer history entry
 */
export interface TransferHistoryItem {
    id: string;
    type: 'upload' | 'download';
    localPath: string;
    remotePath: string;
    size: number;
    timestamp: Date;
    duration: number;
    success: boolean;
    error?: string;
}

/**
 * Connection status
 */
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * FTP Configuration stored in .ftpconfig.json
 */
export interface FtpConfig {
    version: string;
    profiles: Omit<FtpProfile, 'password'>[];
    activeProfile?: string;
    ignorePatterns?: string[];
    /** Maps relative folder paths to profile names */
    folderMappings?: Record<string, string>;
}
