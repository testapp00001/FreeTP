import * as vscode from 'vscode';
import * as path from 'path';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpFileItem } from '../types';
import { logger } from '../utils/logger';
import { showAutoDismissNotification } from '../utils/fileUtils';

/**
 * Register file operation commands (delete, rename, create folder)
 */
export function registerFileCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager,
    refreshExplorer: () => void
): void {
    // Delete remote file/folder
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.deleteRemote', async (item?: any) => {
            await deleteRemote(connectionManager, item, refreshExplorer);
        })
    );

    // Rename remote file/folder
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.renameRemote', async (item?: any) => {
            await renameRemote(connectionManager, item, refreshExplorer);
        })
    );

    // Create remote folder
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.createFolder', async (item?: any) => {
            await createFolder(connectionManager, item, refreshExplorer);
        })
    );

    // Refresh explorer
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.refresh', () => {
            refreshExplorer();
        })
    );
}

async function deleteRemote(
    connectionManager: FtpConnectionManager,
    item?: any,
    refreshExplorer?: () => void
): Promise<void> {
    try {
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        if (!item || !item.ftpItem) {
            vscode.window.showWarningMessage('No item selected');
            return;
        }

        const ftpItem: FtpFileItem = item.ftpItem;

        // Confirmation
        const config = vscode.workspace.getConfiguration('freetp');
        if (config.get<boolean>('confirmBeforeDelete', true)) {
            const confirm = await vscode.window.showWarningMessage(
                `Delete ${ftpItem.type} "${ftpItem.name}" from server?`,
                { modal: true },
                'Delete',
                'Cancel'
            );
            
            if (confirm !== 'Delete') {
                return;
            }
        }

        await connectionManager.withConnection(async (client) => {
            if (ftpItem.type === 'folder') {
                await client.deleteDirectory(ftpItem.path);
            } else {
                await client.deleteFile(ftpItem.path);
            }
        });

        showAutoDismissNotification(`Deleted: ${ftpItem.name}`);
        logger.info(`Deleted remote ${ftpItem.type}: ${ftpItem.path}`);

        if (refreshExplorer) {
            refreshExplorer();
        }

    } catch (error) {
        logger.error('Delete failed', error as Error);
        vscode.window.showErrorMessage(`Delete failed: ${(error as Error).message}`);
    }
}

async function renameRemote(
    connectionManager: FtpConnectionManager,
    item?: any,
    refreshExplorer?: () => void
): Promise<void> {
    try {
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        if (!item || !item.ftpItem) {
            vscode.window.showWarningMessage('No item selected');
            return;
        }

        const ftpItem: FtpFileItem = item.ftpItem;

        const newName = await vscode.window.showInputBox({
            prompt: `Rename ${ftpItem.type}`,
            value: ftpItem.name,
            validateInput: (value) => {
                if (!value.trim()) {
                    return 'Name cannot be empty';
                }
                if (value.includes('/') || value.includes('\\')) {
                    return 'Name cannot contain / or \\';
                }
                return null;
            }
        });

        if (!newName || newName === ftpItem.name) {
            return;
        }

        const parentPath = path.posix.dirname(ftpItem.path);
        const newPath = path.posix.join(parentPath, newName);

        await connectionManager.withConnection(async (client) => {
            await client.rename(ftpItem.path, newPath);
        });

        showAutoDismissNotification(`Renamed to: ${newName}`);
        logger.info(`Renamed: ${ftpItem.path} -> ${newPath}`);

        if (refreshExplorer) {
            refreshExplorer();
        }

    } catch (error) {
        logger.error('Rename failed', error as Error);
        vscode.window.showErrorMessage(`Rename failed: ${(error as Error).message}`);
    }
}

async function createFolder(
    connectionManager: FtpConnectionManager,
    item?: any,
    refreshExplorer?: () => void
): Promise<void> {
    try {
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        // Get parent path
        let parentPath = '/';
        if (item && item.ftpItem && item.ftpItem.type === 'folder') {
            parentPath = item.ftpItem.path;
        } else {
            const profile = connectionManager.getProfile();
            parentPath = profile?.remotePath || '/';
        }

        const folderName = await vscode.window.showInputBox({
            prompt: 'New folder name',
            placeHolder: 'folder-name',
            validateInput: (value) => {
                if (!value.trim()) {
                    return 'Name cannot be empty';
                }
                if (value.includes('/') || value.includes('\\')) {
                    return 'Name cannot contain / or \\';
                }
                return null;
            }
        });

        if (!folderName) {
            return;
        }

        const newPath = path.posix.join(parentPath, folderName);

        await connectionManager.withConnection(async (client) => {
            await client.createDirectory(newPath);
        });

        showAutoDismissNotification(`Created folder: ${folderName}`);
        logger.info(`Created folder: ${newPath}`);

        if (refreshExplorer) {
            refreshExplorer();
        }

    } catch (error) {
        logger.error('Create folder failed', error as Error);
        vscode.window.showErrorMessage(`Create folder failed: ${(error as Error).message}`);
    }
}
