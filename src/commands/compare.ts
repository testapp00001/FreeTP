import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpFileItem } from '../types';
import { logger } from '../utils/logger';
import { getWorkspaceRoot, remoteToLocalPath, ensureDir, getTempFilePath } from '../utils/fileUtils';

/**
 * Register compare commands
 */
export function registerCompareCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager
): void {
    // Compare file with remote
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.compareFile', async (uri?: vscode.Uri | any) => {
            await compareFileCommand(connectionManager, uri);
        })
    );
}

async function compareFileCommand(
    connectionManager: FtpConnectionManager,
    uri?: vscode.Uri | any
): Promise<void> {
    try {
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        const profile = connectionManager.getProfile();
        if (!profile) {
            return;
        }

        let localPath: string;
        let remotePath: string;

        // Check if called from FTP Explorer (with FtpFileItem)
        if (uri && uri.ftpItem) {
            const ftpItem: FtpFileItem = uri.ftpItem;
            remotePath = ftpItem.path;
            localPath = remoteToLocalPath(ftpItem.path, workspaceRoot, profile.remotePath);
        } 
        // Called from SCM (Source Control) context menu
        else if (uri && uri.resourceUri) {
            localPath = uri.resourceUri.fsPath;
            const relativePath = path.relative(workspaceRoot, localPath);
            remotePath = path.posix.join(profile.remotePath, relativePath.replace(/\\/g, '/'));
        }
        // Called from local file explorer or editor
        else if (uri instanceof vscode.Uri) {
            localPath = uri.fsPath;
            const relativePath = path.relative(workspaceRoot, localPath);
            remotePath = path.posix.join(profile.remotePath, relativePath.replace(/\\/g, '/'));
        }
        // Use active editor
        else {
            const activeEditor = vscode.window.activeTextEditor;
            if (!activeEditor) {
                vscode.window.showWarningMessage('No file selected');
                return;
            }
            localPath = activeEditor.document.uri.fsPath;
            const relativePath = path.relative(workspaceRoot, localPath);
            remotePath = path.posix.join(profile.remotePath, relativePath.replace(/\\/g, '/'));
        }

        // Check if local file exists
        const localExists = fs.existsSync(localPath);
        
        // Download remote file to temp
        const tempPath = getTempFilePath(remotePath);
        await ensureDir(path.dirname(tempPath));

        let remoteExists = true;
        try {
            await connectionManager.withConnection(async (client) => {
                await client.downloadFile(remotePath, tempPath);
            });
        } catch (error) {
            remoteExists = false;
            logger.warn(`Remote file not found: ${remotePath}`);
        }

        if (!localExists && !remoteExists) {
            vscode.window.showWarningMessage('File does not exist locally or remotely');
            return;
        }

        if (!remoteExists) {
            vscode.window.showInformationMessage('File only exists locally (not on server)');
            return;
        }

        if (!localExists) {
            // Only remote exists - ask to download
            const action = await vscode.window.showInformationMessage(
                'File only exists on server. Download it?',
                'Download',
                'Cancel'
            );
            
            if (action === 'Download') {
                await ensureDir(path.dirname(localPath));
                await fs.promises.copyFile(tempPath, localPath);
                const doc = await vscode.workspace.openTextDocument(localPath);
                await vscode.window.showTextDocument(doc);
            }
            return;
        }

        // Both exist - show diff
        const localUri = vscode.Uri.file(localPath);
        const remoteUri = vscode.Uri.file(tempPath);
        
        const fileName = path.basename(localPath);
        const title = `${fileName} (Local ↔ Remote)`;

        await vscode.commands.executeCommand('vscode.diff', 
            remoteUri,  // Left side (Remote/Server)
            localUri,   // Right side (Local)
            title,
            { preview: true }
        );

        logger.info(`Opened diff: ${localPath} vs ${remotePath}`);

    } catch (error) {
        logger.error('Compare failed', error as Error);
        vscode.window.showErrorMessage(`Compare failed: ${(error as Error).message}`);
    }
}
