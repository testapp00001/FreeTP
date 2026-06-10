import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpQueue } from '../ftp/FtpQueue';
import { IgnoreManager } from '../config/IgnoreManager';
import { SyncItem, FtpFileItem, FtpProfile } from '../types';
import { logger } from '../utils/logger';
import { 
    getWorkspaceRoot, 
    localToRemotePath, 
    remoteToLocalPath,
    getAllFiles, 
    getFileStats,
    ensureDir,
    showAutoDismissNotification
} from '../utils/fileUtils';
import { ProfileManager } from '../config/ProfileManager';

/**
 * Register sync commands
 */
export function registerSyncCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    refreshExplorer: () => void
): void {
    // Preview sync changes
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.previewSync', async () => {
            await previewSyncCommand(connectionManager, ignoreManager, profileManager);
        })
    );

    // Sync local to remote
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.syncLocalToRemote', async () => {
            await syncLocalToRemote(connectionManager, queue, ignoreManager, profileManager, refreshExplorer);
        })
    );

    // Sync remote to local
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.syncRemoteToLocal', async () => {
            await syncRemoteToLocal(connectionManager, queue, ignoreManager, profileManager);
        })
    );
}

/**
 * Compare local and remote files to determine sync actions
 */
async function compareFolders(
    connectionManager: FtpConnectionManager,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager
): Promise<SyncItem[]> {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
        throw new Error('No workspace folder open');
    }

    const profile = connectionManager.getProfile();
    if (!profile) {
        throw new Error('No active profile');
    }

    const syncItems: SyncItem[] = [];
    const processedRemotePaths = new Set<string>();

    // Get all local files
    const localFiles = await getAllFiles(workspaceRoot);
    
    // Filter ignored files
    const filteredLocalFiles = localFiles.filter(file => {
        const relativePath = path.relative(workspaceRoot, file);
        return !ignoreManager.isIgnored(relativePath);
    });

    // Get all remote files
    const remoteFiles = await getAllRemoteFilesRecursive(connectionManager, profile.remotePath);

    // Build remote file map
    const remoteFileMap = new Map<string, FtpFileItem>();
    for (const file of remoteFiles) {
        const localEquivalent = profileManager.resolveLocalPath(file.path, profile);
        const relativePath = path.relative(workspaceRoot, localEquivalent);
        remoteFileMap.set(relativePath.replace(/\\/g, '/'), file);
    }

    // Compare local files with remote
    for (const localFile of filteredLocalFiles) {
        const relativePath = path.relative(workspaceRoot, localFile).replace(/\\/g, '/');
        const remotePath = profileManager.resolveRemotePath(localFile, profile);
        const remoteFile = remoteFileMap.get(relativePath);

        processedRemotePaths.add(relativePath);

        if (!remoteFile) {
            // File only exists locally - upload
            const stats = await getFileStats(localFile);
            syncItems.push({
                localPath: localFile,
                remotePath,
                action: 'upload',
                localModified: stats?.mtime,
                localSize: stats?.size
            });
        } else {
            // File exists in both - compare
            const localStats = await getFileStats(localFile);
            const localModified = localStats?.mtime;
            const remoteModified = remoteFile.modifiedDate;

            if (localModified && remoteModified) {
                const localTime = localModified.getTime();
                const remoteTime = remoteModified.getTime();
                const timeDiff = Math.abs(localTime - remoteTime);

                // If times differ by more than 2 seconds, mark as conflict or update
                if (timeDiff > 2000) {
                    if (localTime > remoteTime) {
                        syncItems.push({
                            localPath: localFile,
                            remotePath,
                            action: 'upload',
                            localModified,
                            remoteModified,
                            localSize: localStats?.size,
                            remoteSize: remoteFile.size
                        });
                    } else {
                        syncItems.push({
                            localPath: localFile,
                            remotePath,
                            action: 'download',
                            localModified,
                            remoteModified,
                            localSize: localStats?.size,
                            remoteSize: remoteFile.size
                        });
                    }
                }
            }
        }
    }

    // Find remote-only files (need to download)
    for (const [relativePath, remoteFile] of remoteFileMap) {
        if (!processedRemotePaths.has(relativePath)) {
            const localPath = path.join(workspaceRoot, relativePath);
            syncItems.push({
                localPath,
                remotePath: remoteFile.path,
                action: 'download',
                remoteModified: remoteFile.modifiedDate,
                remoteSize: remoteFile.size
            });
        }
    }

    return syncItems;
}

async function previewSyncCommand(
    connectionManager: FtpConnectionManager,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager
): Promise<void> {
    try {
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'FreeTP: Comparing files...',
            cancellable: false
        }, async () => {
            const syncItems = await compareFolders(connectionManager, ignoreManager, profileManager);

            if (syncItems.length === 0) {
                showAutoDismissNotification('FreeTP: All files are in sync!');
                return;
            }

            // Show preview
            const uploads = syncItems.filter(i => i.action === 'upload').length;
            const downloads = syncItems.filter(i => i.action === 'download').length;
            const conflicts = syncItems.filter(i => i.action === 'conflict').length;

            // Create quick pick items for preview
            const items = syncItems.map(item => {
                const icon = item.action === 'upload' ? '$(cloud-upload)' : 
                            item.action === 'download' ? '$(cloud-download)' :
                            '$(warning)';
                const fileName = path.basename(item.localPath);
                return {
                    label: `${icon} ${fileName}`,
                    description: item.action.toUpperCase(),
                    detail: item.localPath
                };
            });

            await vscode.window.showQuickPick(items, {
                title: `Sync Preview: ${uploads} uploads, ${downloads} downloads, ${conflicts} conflicts`,
                canPickMany: false,
                placeHolder: 'Preview of changes (select to view details)'
            });
        });

    } catch (error) {
        logger.error('Preview sync failed', error as Error);
        vscode.window.showErrorMessage(`Preview failed: ${(error as Error).message}`);
    }
}

async function syncLocalToRemote(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    refreshExplorer: () => void
): Promise<void> {
    try {
        const profile = connectionManager.getProfile() || connectionManager.getLastConnectedProfile();
        if (!profile) {
            vscode.window.showWarningMessage('No active FTP profile. Connect to a server first.');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return;
        }

        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'FreeTP: Syncing local to remote...',
            cancellable: false
        }, async () => {
            // Get all local files
            const localFiles = await getAllFiles(workspaceRoot);
            
            // Filter ignored files
            const filesToUpload = localFiles.filter(file => {
                const relativePath = path.relative(workspaceRoot, file);
                return !ignoreManager.isIgnored(relativePath);
            });

            if (filesToUpload.length === 0) {
                vscode.window.showWarningMessage('No files to sync');
                return;
            }

            // Confirmation
            const confirm = await vscode.window.showInformationMessage(
                `Upload ${filesToUpload.length} files to server?`,
                'Sync All',
                'Cancel'
            );
            
            if (confirm !== 'Sync All') {
                return;
            }

            // Prepare upload items
            const uploadItems: { localPath: string; remotePath: string; size?: number; profile?: FtpProfile }[] = [];
            
            for (const file of filesToUpload) {
                const relativePath = path.relative(workspaceRoot, file).replace(/\\/g, '/');
                const mapping = profileManager.getProfileForFolder(relativePath);
                const targetProfile = mapping?.profile || profile;

                const remotePath = profileManager.resolveRemotePath(file, profile);
                const stats = await getFileStats(file);
                uploadItems.push({
                    localPath: file,
                    remotePath,
                    size: stats?.size || 0,
                    profile: targetProfile
                });
            }

            // Add all to queue
            queue.addUploads(uploadItems);
            
            showAutoDismissNotification(`Syncing ${uploadItems.length} files to server...`);
            logger.info(`Queued ${uploadItems.length} files for sync upload`);
        });

        // Refresh after sync
        setTimeout(refreshExplorer, 2000);

    } catch (error) {
        logger.error('Sync local to remote failed', error as Error);
        vscode.window.showErrorMessage(`Sync failed: ${(error as Error).message}`);
    }
}

async function syncRemoteToLocal(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager
): Promise<void> {
    try {
        const profile = connectionManager.getProfile() || connectionManager.getLastConnectedProfile();
        if (!profile) {
            vscode.window.showWarningMessage('No active FTP profile. Connect to a server first.');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return;
        }

        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'FreeTP: Syncing remote to local...',
            cancellable: false
        }, async () => {
            // Get all remote files
            const remoteFiles = await getAllRemoteFilesRecursive(connectionManager, profile.remotePath);

            if (remoteFiles.length === 0) {
                vscode.window.showWarningMessage('No files found on server');
                return;
            }

            // Filter ignored files
            const filesToDownload = remoteFiles.filter(file => {
                const localPath = profileManager.resolveLocalPath(file.path, profile);
                const relativePath = path.relative(workspaceRoot, localPath);
                return !ignoreManager.isIgnored(relativePath);
            });

            // Confirmation
            const confirm = await vscode.window.showInformationMessage(
                `Download ${filesToDownload.length} files from server?`,
                'Sync All',
                'Cancel'
            );
            
            if (confirm !== 'Sync All') {
                return;
            }

            // Prepare download items
            const downloadItems = filesToDownload.map(file => {
                const targetLocal = profileManager.resolveLocalPath(file.path, profile);
                const targetRelative = path.relative(workspaceRoot, targetLocal).replace(/\\/g, '/');
                const mapping = profileManager.getProfileForFolder(targetRelative);
                const targetProfile = mapping?.profile || profile;

                return {
                    remotePath: file.path,
                    localPath: targetLocal,
                    size: file.size,
                    profile: targetProfile
                };
            });

            // Ensure directories exist
            for (const item of downloadItems) {
                await ensureDir(path.dirname(item.localPath));
            }

            // Add all to queue
            queue.addDownloads(downloadItems);
            
            showAutoDismissNotification(`Syncing ${downloadItems.length} files from server...`);
            logger.info(`Queued ${downloadItems.length} files for sync download`);
        });

    } catch (error) {
        logger.error('Sync remote to local failed', error as Error);
        vscode.window.showErrorMessage(`Sync failed: ${(error as Error).message}`);
    }
}

/**
 * Get all files in a remote folder recursively
 */
async function getAllRemoteFilesRecursive(
    connectionManager: FtpConnectionManager,
    remotePath: string
): Promise<FtpFileItem[]> {
    const files: FtpFileItem[] = [];
    
    async function scan(currentPath: string): Promise<void> {
        try {
            const items = await connectionManager.withConnection(async (client) => {
                return await client.list(currentPath);
            });
            
            for (const item of items) {
                if (item.type === 'file') {
                    files.push(item);
                } else if (item.type === 'folder') {
                    await scan(item.path);
                }
            }
        } catch (error) {
            logger.warn(`Failed to scan ${currentPath}: ${(error as Error).message}`);
        }
    }
    
    await scan(remotePath);
    return files;
}
