import * as vscode from 'vscode';
import * as path from 'path';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpFileItem } from '../types';
import { logger } from '../utils/logger';

/**
 * Tree item for FTP Explorer
 */
class FtpTreeItem extends vscode.TreeItem {
    constructor(
        public readonly ftpItem: FtpFileItem,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(ftpItem.name, collapsibleState);
        
        this.tooltip = `${ftpItem.path}\nSize: ${formatSize(ftpItem.size)}\nModified: ${ftpItem.modifiedDate.toLocaleString()}`;
        this.description = ftpItem.type === 'file' ? formatSize(ftpItem.size) : '';
        
        if (ftpItem.type === 'file') {
            this.contextValue = 'file';
            this.iconPath = vscode.ThemeIcon.File;
            this.command = {
                command: 'freetp.openRemoteFile',
                title: 'Open File',
                arguments: [this]
            };
        } else {
            this.contextValue = 'folder';
            this.iconPath = vscode.ThemeIcon.Folder;
        }
    }
}

function formatSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

/**
 * Tree data provider for FTP Explorer view
 */
export class FtpExplorerProvider implements vscode.TreeDataProvider<FtpTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<FtpTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private connectionManager: FtpConnectionManager;
    private cache: Map<string, FtpFileItem[]> = new Map();

    constructor(connectionManager: FtpConnectionManager) {
        this.connectionManager = connectionManager;

        // Refresh on connection changes
        this.connectionManager.onStatusChange((status) => {
            if (status === 'connected' || status === 'disconnected') {
                this.cache.clear();
                this.refresh();
            }
        });
    }

    refresh(item?: FtpTreeItem): void {
        if (item) {
            // Clear cache for this path and below
            const pathPrefix = item.ftpItem.path;
            for (const key of this.cache.keys()) {
                if (key.startsWith(pathPrefix)) {
                    this.cache.delete(key);
                }
            }
        } else {
            this.cache.clear();
        }
        this._onDidChangeTreeData.fire(item);
    }

    getTreeItem(element: FtpTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: FtpTreeItem): Promise<FtpTreeItem[]> {
        if (!this.connectionManager.isConnected) {
            return [];
        }

        try {
            const remotePath = element?.ftpItem.path || '/';
            
            // Check cache
            if (this.cache.has(remotePath)) {
                return this.createTreeItems(this.cache.get(remotePath)!);
            }

            // Fetch from server
            const items = await this.connectionManager.withConnection(async (client) => {
                const profile = client.getProfile();
                const basePath = profile?.remotePath || '/';
                const fullPath = element ? element.ftpItem.path : basePath;
                return await client.list(fullPath);
            });

            // Sort: folders first, then files, alphabetically
            items.sort((a, b) => {
                if (a.type !== b.type) {
                    return a.type === 'folder' ? -1 : 1;
                }
                return a.name.localeCompare(b.name);
            });

            // Cache results
            this.cache.set(remotePath, items);

            return this.createTreeItems(items);
        } catch (error) {
            logger.error('Failed to get children', error as Error);
            return [];
        }
    }

    private createTreeItems(items: FtpFileItem[]): FtpTreeItem[] {
        return items.map(item => {
            const collapsibleState = item.type === 'folder'
                ? vscode.TreeItemCollapsibleState.Collapsed
                : vscode.TreeItemCollapsibleState.None;
            return new FtpTreeItem(item, collapsibleState);
        });
    }

    /**
     * Get parent for element (required for reveal)
     */
    getParent(element: FtpTreeItem): vscode.ProviderResult<FtpTreeItem> {
        const parentPath = path.posix.dirname(element.ftpItem.path);
        if (parentPath === element.ftpItem.path) {
            return null;
        }

        const parentName = path.posix.basename(parentPath);
        const parentItem: FtpFileItem = {
            name: parentName || '/',
            path: parentPath,
            type: 'folder',
            size: 0,
            modifiedDate: new Date(),
        };

        return new FtpTreeItem(parentItem, vscode.TreeItemCollapsibleState.Collapsed);
    }

    dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
