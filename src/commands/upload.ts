import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpQueue } from '../ftp/FtpQueue';
import { IgnoreManager } from '../config/IgnoreManager';
import { ProfileManager } from '../config/ProfileManager';
import { logger } from '../utils/logger';
import { getWorkspaceRoot, localToRemotePath, getAllFiles, getFileStats, showAutoDismissNotification } from '../utils/fileUtils';
import { FtpProfile } from '../types';

/**
 * Register upload commands
 */
export function registerUploadCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    refreshExplorer: () => void
): void {
    // Upload file(s) - supports multi-selection
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.uploadFile', async (uri?: vscode.Uri, selectedItems?: any[]) => {
            await uploadFiles(connectionManager, queue, ignoreManager, profileManager, uri, selectedItems, refreshExplorer);
        })
    );

    // Upload folder(s) - supports multi-selection
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.uploadFolder', async (uri?: vscode.Uri, selectedItems?: any[]) => {
            await uploadFolders(connectionManager, queue, ignoreManager, profileManager, uri, selectedItems, refreshExplorer);
        })
    );

    // Upload from Source Control (SCM) - supports multi-selection
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.uploadScmFiles', async (...resourceStates: any[]) => {
            await uploadScmFiles(connectionManager, queue, ignoreManager, profileManager, resourceStates, refreshExplorer);
        })
    );

    // Auto upload on save
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (document) => {
            const config = vscode.workspace.getConfiguration('freetp');
            if (config.get<boolean>('autoUploadOnSave', false)) {
                const hasActiveProfile = connectionManager.isConnected || connectionManager.getLastConnectedProfile();
                if (hasActiveProfile) {
                    await uploadSingleFile(connectionManager, queue, ignoreManager, profileManager, document.uri, refreshExplorer, true);
                }
            }
        })
    );
}

/**
 * Extract file path from various input types (Uri, SCM resource, etc.)
 */
function extractFilePath(item: any): string | null {
    if (!item) return null;
    
    // SCM resource state
    if (item.resourceUri) {
        return item.resourceUri.fsPath;
    }
    // VS Code Uri
    if (item instanceof vscode.Uri) {
        return item.fsPath;
    }
    // Uri-like object
    if (item.fsPath) {
        return item.fsPath;
    }
    return null;
}

/**
 * Check if item is a directory
 */
async function isDirectory(filePath: string): Promise<boolean> {
    try {
        const stats = await fs.promises.stat(filePath);
        return stats.isDirectory();
    } catch {
        return false;
    }
}

/**
 * Upload multiple files (supports multi-selection)
 */
async function uploadFiles(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    uri?: vscode.Uri | any,
    selectedItems?: any[],
    refreshExplorer?: () => void
): Promise<void> {
    try {
        // Resolve profile
        const profile = connectionManager.getProfile() || connectionManager.getLastConnectedProfile();
        if (!profile) {
            vscode.window.showWarningMessage('No active FTP profile selected. Connect to a server first.');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        // Collect all file paths from selection
        let filePaths: string[] = [];

        // Check for multi-selection (second argument contains all selected items)
        if (selectedItems && Array.isArray(selectedItems) && selectedItems.length > 0) {
            for (const item of selectedItems) {
                const filePath = extractFilePath(item);
                if (filePath) {
                    // If it's a directory, get all files from it
                    if (await isDirectory(filePath)) {
                        const files = await getAllFiles(filePath);
                        filePaths.push(...files);
                    } else {
                        filePaths.push(filePath);
                    }
                }
            }
        }
        // Single selection or FTP Explorer
        else if (uri) {
            // FTP Explorer - show picker
            if (uri.ftpItem) {
                const files = await vscode.window.showOpenDialog({
                    canSelectFiles: true,
                    canSelectFolders: true,
                    canSelectMany: true,
                    title: 'Select files/folders to upload'
                });
                
                if (!files || files.length === 0) {
                    return;
                }
                
                for (const file of files) {
                    if (await isDirectory(file.fsPath)) {
                        const allFiles = await getAllFiles(file.fsPath);
                        filePaths.push(...allFiles);
                    } else {
                        filePaths.push(file.fsPath);
                    }
                }
            } else {
                const filePath = extractFilePath(uri);
                if (filePath) {
                    if (await isDirectory(filePath)) {
                        filePaths = await getAllFiles(filePath);
                    } else {
                        filePaths.push(filePath);
                    }
                }
            }
        }
        // No selection - use active editor
        else {
            const activeEditor = vscode.window.activeTextEditor;
            if (!activeEditor) {
                vscode.window.showWarningMessage('No file selected');
                return;
            }
            filePaths.push(activeEditor.document.uri.fsPath);
        }

        if (filePaths.length === 0) {
            vscode.window.showWarningMessage('No files to upload');
            return;
        }

        // Filter ignored files
        const filesToUpload = filePaths.filter(file => {
            const relativePath = path.relative(workspaceRoot, file);
            return !ignoreManager.isIgnored(relativePath);
        });

        if (filesToUpload.length === 0) {
            vscode.window.showWarningMessage('No files to upload (all files ignored)');
            return;
        }

        // Confirmation
        const config = vscode.workspace.getConfiguration('freetp');
        if (config.get<boolean>('confirmBeforeUpload', true)) {
            const message = filesToUpload.length === 1
                ? `Upload ${path.basename(filesToUpload[0])}?`
                : `Upload ${filesToUpload.length} files?`;
            
            const confirm = await vscode.window.showInformationMessage(
                message,
                'Upload',
                'Cancel'
            );
            if (confirm !== 'Upload') {
                return;
            }
        }

        // Prepare and queue uploads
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

        queue.addUploads(uploadItems);
        
        const message = uploadItems.length === 1
            ? `Uploading: ${path.basename(uploadItems[0].localPath)}`
            : `Uploading ${uploadItems.length} files...`;
        showAutoDismissNotification(message);
        logger.info(`Queued ${uploadItems.length} files for upload`);

        if (refreshExplorer) {
            setTimeout(refreshExplorer, 2000);
        }
    } catch (error) {
        logger.error('Upload failed', error as Error);
        vscode.window.showErrorMessage(`Upload failed: ${(error as Error).message}`);
    }
}

/**
 * Upload single file (for auto-upload on save)
 */
async function uploadSingleFile(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    uri: vscode.Uri,
    refreshExplorer?: () => void,
    isAutoUpload = false
): Promise<void> {
    try {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return;
        }

        const filePath = uri.fsPath;
        const relativePath = path.relative(workspaceRoot, filePath);
        
        if (ignoreManager.isIgnored(relativePath)) {
            return;
        }

        const profile = connectionManager.getProfile() || connectionManager.getLastConnectedProfile();
        if (!profile) {
            return;
        }

        const relativePathNormalized = relativePath.replace(/\\/g, '/');
        const mapping = profileManager.getProfileForFolder(relativePathNormalized);
        const targetProfile = mapping?.profile || profile;

        const remotePath = profileManager.resolveRemotePath(filePath, profile);
        const stats = await getFileStats(filePath);
        
        queue.addUpload(filePath, remotePath, stats?.size || 0, targetProfile);
        logger.info(`Auto-upload: ${filePath} -> ${remotePath}`);

        if (refreshExplorer) {
            setTimeout(refreshExplorer, 1000);
        }
    } catch (error) {
        logger.error('Auto-upload failed', error as Error);
    }
}

/**
 * Upload folders (supports multi-selection)
 */
async function uploadFolders(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    uri?: vscode.Uri | any,
    selectedItems?: any[],
    refreshExplorer?: () => void
): Promise<void> {
    // Reuse uploadFiles which handles both files and folders
    await uploadFiles(connectionManager, queue, ignoreManager, profileManager, uri, selectedItems, refreshExplorer);
}

/**
 * Upload files selected in Source Control (SCM) - supports multi-selection
 */
async function uploadScmFiles(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    profileManager: ProfileManager,
    resourceStates: any[],
    refreshExplorer?: () => void
): Promise<void> {
    if (!resourceStates || resourceStates.length === 0) {
        return;
    }
    // Delegate to uploadFiles, passing the first state as uri and the full array as selectedItems
    await uploadFiles(
        connectionManager,
        queue,
        ignoreManager,
        profileManager,
        resourceStates[0],
        resourceStates,
        refreshExplorer
    );
}

