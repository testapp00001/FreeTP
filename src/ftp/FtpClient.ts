import * as ftp from 'basic-ftp';
import * as path from 'path';
import { FtpProfile, FtpFileItem } from '../types';
import { logger } from '../utils/logger';

/**
 * FTP Client wrapper around basic-ftp library
 * Provides a clean interface for FTP operations
 */
export class FtpClient {
    private client: ftp.Client;
    private profile: FtpProfile | null = null;
    private _isConnected: boolean = false;

    constructor() {
        this.client = new ftp.Client();
        this.client.ftp.verbose = false;
    }

    get isConnected(): boolean {
        return this._isConnected && !this.client.closed;
    }

    /**
     * Connect to FTP server
     */
    async connect(profile: FtpProfile, password: string): Promise<void> {
        try {
            logger.info(`Connecting to ${profile.host}:${profile.port}...`);
            
            await this.client.access({
                host: profile.host,
                port: profile.port,
                user: profile.username,
                password: password,
                secure: profile.protocol === 'ftps',
                secureOptions: profile.protocol === 'ftps' ? { rejectUnauthorized: false } : undefined,
            });

            this.profile = profile;
            this._isConnected = true;
            
            // Navigate to remote path
            if (profile.remotePath && profile.remotePath !== '/') {
                await this.client.cd(profile.remotePath);
            }
            
            logger.info(`Connected to ${profile.host} successfully`);
        } catch (error) {
            this._isConnected = false;
            logger.error(`Failed to connect to ${profile.host}`, error as Error);
            throw error;
        }
    }

    /**
     * Disconnect from FTP server
     */
    async disconnect(): Promise<void> {
        try {
            this.client.close();
            this._isConnected = false;
            logger.info('Disconnected from FTP server');
        } catch (error) {
            logger.error('Error during disconnect', error as Error);
        }
    }

    /**
     * List files and folders in a directory
     */
    async list(remotePath: string = '/'): Promise<FtpFileItem[]> {
        try {
            await this.client.cd(remotePath);
            const items = await this.client.list();
            
            return items.map(item => ({
                name: item.name,
                path: path.posix.join(remotePath, item.name),
                type: item.isDirectory ? 'folder' as const : 'file' as const,
                size: item.size,
                modifiedDate: item.modifiedAt || new Date(),
                permissions: item.permissions?.toString(),
            }));
        } catch (error) {
            logger.error(`Failed to list directory: ${remotePath}`, error as Error);
            throw error;
        }
    }

    /**
     * Upload a single file
     */
    async uploadFile(
        localPath: string, 
        remotePath: string,
        onProgress?: (progress: number, bytes: number) => void
    ): Promise<void> {
        try {
            logger.info(`Uploading ${localPath} to ${remotePath}`);
            
            const remoteDir = path.posix.dirname(remotePath);
            const remoteFile = path.posix.basename(remotePath);
            
            // Ensure remote directory exists and cd to it
            await this.ensureRemoteDir(remoteDir);
            await this.client.cd(remoteDir);
            
            // Track progress
            if (onProgress) {
                this.client.trackProgress(info => {
                    onProgress(info.bytes / info.bytesOverall * 100, info.bytes);
                });
            }
            
            await this.client.uploadFrom(localPath, remoteFile);
            
            // Stop tracking
            this.client.trackProgress();
            
            logger.info(`Upload complete: ${remotePath}`);
        } catch (error) {
            this.client.trackProgress();
            logger.error(`Failed to upload ${localPath}`, error as Error);
            throw error;
        }
    }

    /**
     * Download a single file
     */
    async downloadFile(
        remotePath: string, 
        localPath: string,
        onProgress?: (progress: number, bytes: number) => void
    ): Promise<void> {
        try {
            logger.info(`Downloading ${remotePath} to ${localPath}`);
            
            // Ensure local directory exists
            const localDir = path.dirname(localPath);
            const fs = await import('fs');
            await fs.promises.mkdir(localDir, { recursive: true });
            
            const remoteDir = path.posix.dirname(remotePath);
            const remoteFile = path.posix.basename(remotePath);
            
            // cd to remote directory
            await this.client.cd(remoteDir);
            
            // Track progress
            if (onProgress) {
                this.client.trackProgress(info => {
                    onProgress(info.bytes / info.bytesOverall * 100, info.bytes);
                });
            }
            
            await this.client.downloadTo(localPath, remoteFile);
            
            // Stop tracking
            this.client.trackProgress();
            
            logger.info(`Download complete: ${localPath}`);
        } catch (error) {
            this.client.trackProgress();
            logger.error(`Failed to download ${remotePath}`, error as Error);
            throw error;
        }
    }

    /**
     * Upload a directory recursively
     */
    async uploadDirectory(localPath: string, remotePath: string): Promise<void> {
        try {
            logger.info(`Uploading directory ${localPath} to ${remotePath}`);
            await this.client.uploadFromDir(localPath, remotePath);
            logger.info(`Directory upload complete: ${remotePath}`);
        } catch (error) {
            logger.error(`Failed to upload directory ${localPath}`, error as Error);
            throw error;
        }
    }

    /**
     * Download a directory recursively
     */
    async downloadDirectory(remotePath: string, localPath: string): Promise<void> {
        try {
            logger.info(`Downloading directory ${remotePath} to ${localPath}`);
            await this.client.downloadToDir(localPath, remotePath);
            logger.info(`Directory download complete: ${localPath}`);
        } catch (error) {
            logger.error(`Failed to download directory ${remotePath}`, error as Error);
            throw error;
        }
    }

    /**
     * Delete a remote file
     */
    async deleteFile(remotePath: string): Promise<void> {
        try {
            logger.info(`Deleting remote file: ${remotePath}`);
            const remoteDir = path.posix.dirname(remotePath);
            const remoteFile = path.posix.basename(remotePath);
            await this.client.cd(remoteDir);
            await this.client.remove(remoteFile);
            logger.info(`Deleted: ${remotePath}`);
        } catch (error) {
            logger.error(`Failed to delete file ${remotePath}`, error as Error);
            throw error;
        }
    }

    /**
     * Delete a remote directory recursively
     */
    async deleteDirectory(remotePath: string): Promise<void> {
        try {
            logger.info(`Deleting remote directory: ${remotePath}`);
            await this.client.removeDir(remotePath);
            logger.info(`Deleted directory: ${remotePath}`);
        } catch (error) {
            logger.error(`Failed to delete directory ${remotePath}`, error as Error);
            throw error;
        }
    }

    /**
     * Rename a remote file or directory
     */
    async rename(oldPath: string, newPath: string): Promise<void> {
        try {
            logger.info(`Renaming ${oldPath} to ${newPath}`);
            await this.client.rename(oldPath, newPath);
            logger.info(`Renamed successfully`);
        } catch (error) {
            logger.error(`Failed to rename ${oldPath}`, error as Error);
            throw error;
        }
    }

    /**
     * Create a remote directory
     */
    async createDirectory(remotePath: string): Promise<void> {
        try {
            logger.info(`Creating remote directory: ${remotePath}`);
            await this.client.ensureDir(remotePath);
            logger.info(`Created directory: ${remotePath}`);
        } catch (error) {
            logger.error(`Failed to create directory ${remotePath}`, error as Error);
            throw error;
        }
    }

    /**
     * Ensure remote directory exists (create if not)
     */
    async ensureRemoteDir(remotePath: string): Promise<void> {
        try {
            await this.client.ensureDir(remotePath);
        } catch (error) {
            // Directory might already exist, ignore error
        }
    }

    /**
     * Get file size
     */
    async getFileSize(remotePath: string): Promise<number> {
        try {
            const remoteDir = path.posix.dirname(remotePath);
            const remoteFile = path.posix.basename(remotePath);
            await this.client.cd(remoteDir);
            return await this.client.size(remoteFile);
        } catch {
            return 0;
        }
    }

    /**
     * Get last modified time
     */
    async getModifiedTime(remotePath: string): Promise<Date | null> {
        try {
            const remoteDir = path.posix.dirname(remotePath);
            const remoteFile = path.posix.basename(remotePath);
            await this.client.cd(remoteDir);
            return await this.client.lastMod(remoteFile);
        } catch {
            return null;
        }
    }

    /**
     * Check if path exists on remote
     */
    async exists(remotePath: string): Promise<boolean> {
        try {
            const remoteDir = path.posix.dirname(remotePath);
            const remoteFile = path.posix.basename(remotePath);
            await this.client.cd(remoteDir);
            await this.client.size(remoteFile);
            return true;
        } catch {
            // Try as directory
            try {
                await this.client.cd(remotePath);
                return true;
            } catch {
                return false;
            }
        }
    }

    /**
     * Get current working directory
     */
    async pwd(): Promise<string> {
        return await this.client.pwd();
    }

    /**
     * Change directory
     */
    async cd(remotePath: string): Promise<void> {
        await this.client.cd(remotePath);
    }

    /**
     * Get the underlying client for advanced operations
     */
    getRawClient(): ftp.Client {
        return this.client;
    }

    /**
     * Get current profile
     */
    getProfile(): FtpProfile | null {
        return this.profile;
    }
}
