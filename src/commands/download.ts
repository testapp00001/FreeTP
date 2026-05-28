import * as vscode from 'vscode';
import * as path from 'path';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpQueue } from '../ftp/FtpQueue';
import { FtpFileItem } from '../types';
import { logger } from '../utils/logger';
import { getWorkspaceRoot, remoteToLocalPath, ensureDir } from '../utils/fileUtils';
import { ProfileManager } from '../config/ProfileManager';

/**
 * Register download commands
 */
export function registerDownloadCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    profileManager: ProfileManager
): void {
    // Download single file
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.downloadFile', async (item?: any) => {
            await downloadFile(connectionManager, queue, profileManager, item);
        })
    );

    // Download folder
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.downloadFolder', async (item?: any) => {
            await downloadFolder(connectionManager, queue, profileManager, item);
        })
    );

    // Open remote file (download to temp and open)
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.openRemoteFile', async (item?: any) => {
            await openRemoteFile(connectionManager, item);
        })
    );
}

async function downloadFile(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    profileManager: ProfileManager,
    item?: any
): Promise<void> {
    try {
        const profile = connectionManager.getProfile() || connectionManager.getLastConnectedProfile();
        if (!profile) {
            vscode.window.showWarningMessage('No active FTP profile. Connect to a server first.');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        // Get remote file info
        let ftpItem: FtpFileItem;
        
        if (item && item.ftpItem) {
            ftpItem = item.ftpItem;
        } else {
            // Prompt for remote path
            const remotePath = await vscode.window.showInputBox({
                prompt: 'Enter remote file path to download',
                placeHolder: '/path/to/file.txt'
            });
            
            if (!remotePath) {
                return;
            }

            ftpItem = {
                name: path.posix.basename(remotePath),
                path: remotePath,
                type: 'file',
                size: 0,
                modifiedDate: new Date()
            };
        }

        // Calculate local path
        const localPath = profileManager.resolveLocalPath(ftpItem.path, profile);

        // Confirmation
        const config = vscode.workspace.getConfiguration('freetp');
        if (config.get<boolean>('confirmBeforeDownload', true)) {
            const confirm = await vscode.window.showInformationMessage(
                `Download ${ftpItem.name} to ${localPath}?`,
                'Download',
                'Cancel'
            );
            if (confirm !== 'Download') {
                return;
            }
        }

        // Ensure directory exists
        await ensureDir(path.dirname(localPath));

        // Add to queue
        queue.addDownload(ftpItem.path, localPath, ftpItem.size, profile);
        
        vscode.window.showInformationMessage(`Downloading: ${ftpItem.name}`);
        logger.info(`Queued download: ${ftpItem.path} -> ${localPath}`);

    } catch (error) {
        logger.error('Download failed', error as Error);
        vscode.window.showErrorMessage(`Download failed: ${(error as Error).message}`);
    }
}

async function downloadFolder(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    profileManager: ProfileManager,
    item?: any
): Promise<void> {
    try {
        const profile = connectionManager.getProfile() || connectionManager.getLastConnectedProfile();
        if (!profile) {
            vscode.window.showWarningMessage('No active FTP profile. Connect to a server first.');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        // Get remote folder info
        let remotePath: string;
        
        if (item && item.ftpItem) {
            remotePath = item.ftpItem.path;
        } else {
            // Prompt for remote path
            const input = await vscode.window.showInputBox({
                prompt: 'Enter remote folder path to download',
                placeHolder: '/path/to/folder'
            });
            
            if (!input) {
                return;
            }
            remotePath = input;
        }

        // Get all files in the remote folder recursively
        const files = await getAllRemoteFiles(connectionManager, remotePath);
        
        if (files.length === 0) {
            vscode.window.showWarningMessage('No files found in folder');
            return;
        }

        // Confirmation
        const config = vscode.workspace.getConfiguration('freetp');
        if (config.get<boolean>('confirmBeforeDownload', true)) {
            const confirm = await vscode.window.showInformationMessage(
                `Download ${files.length} files from ${path.posix.basename(remotePath)}?`,
                'Download All',
                'Cancel'
            );
            if (confirm !== 'Download All') {
                return;
            }
        }

        // Prepare download items
        const downloadItems = files.map(file => ({
            remotePath: file.path,
            localPath: profileManager.resolveLocalPath(file.path, profile),
            size: file.size,
            profile: profile
        }));

        // Ensure directories exist
        for (const item of downloadItems) {
            await ensureDir(path.dirname(item.localPath));
        }

        // Add all to queue
        queue.addDownloads(downloadItems);
        
        vscode.window.showInformationMessage(`Downloading ${downloadItems.length} files...`);
        logger.info(`Queued ${downloadItems.length} files for download`);

    } catch (error) {
        logger.error('Folder download failed', error as Error);
        vscode.window.showErrorMessage(`Download failed: ${(error as Error).message}`);
    }
}

async function openRemoteFile(
    connectionManager: FtpConnectionManager,
    item?: any
): Promise<void> {
    try {
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        if (!item || !item.ftpItem) {
            return;
        }

        const ftpItem: FtpFileItem = item.ftpItem;
        
        // Download to temp directory
        const os = await import('os');
        const tempDir = path.join(os.tmpdir(), 'freetp');
        await ensureDir(tempDir);
        
        const localPath = path.join(tempDir, `${Date.now()}-${ftpItem.name}`);

        // Download file
        await connectionManager.withConnection(async (client) => {
            await client.downloadFile(ftpItem.path, localPath);
        });

        // Open in editor
        const doc = await vscode.workspace.openTextDocument(localPath);
        await vscode.window.showTextDocument(doc);

        logger.info(`Opened remote file: ${ftpItem.path}`);

    } catch (error) {
        logger.error('Open remote file failed', error as Error);
        vscode.window.showErrorMessage(`Failed to open file: ${(error as Error).message}`);
    }
}

/**
 * Get all files in a remote folder recursively
 */
async function getAllRemoteFiles(
    connectionManager: FtpConnectionManager,
    remotePath: string
): Promise<FtpFileItem[]> {
    const files: FtpFileItem[] = [];
    
    async function scan(currentPath: string): Promise<void> {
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
    }
    
    await scan(remotePath);
    return files;
}
