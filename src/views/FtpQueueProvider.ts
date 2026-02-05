import * as vscode from 'vscode';
import { FtpQueue } from '../ftp/FtpQueue';
import { TransferItem } from '../types';
import { formatFileSize } from '../utils/fileUtils';
import * as path from 'path';

/**
 * Tree item for Transfer Queue
 */
class QueueTreeItem extends vscode.TreeItem {
    constructor(public readonly transfer: TransferItem) {
        const fileName = path.basename(transfer.localPath);
        super(fileName, vscode.TreeItemCollapsibleState.None);

        const icon = transfer.type === 'upload' ? '$(cloud-upload)' : '$(cloud-download)';
        const statusIcon = this.getStatusIcon(transfer.status);
        
        this.description = `${statusIcon} ${transfer.progress.toFixed(0)}%`;
        this.tooltip = this.createTooltip();
        this.contextValue = `queueItem-${transfer.status}`;
        
        this.iconPath = transfer.type === 'upload' 
            ? new vscode.ThemeIcon('cloud-upload')
            : new vscode.ThemeIcon('cloud-download');
    }

    private getStatusIcon(status: TransferItem['status']): string {
        switch (status) {
            case 'pending': return '$(clock)';
            case 'transferring': return '$(sync~spin)';
            case 'completed': return '$(check)';
            case 'failed': return '$(error)';
            case 'paused': return '$(debug-pause)';
            default: return '';
        }
    }

    private createTooltip(): string {
        const transfer = this.transfer;
        let tooltip = `${transfer.type.toUpperCase()}\n`;
        tooltip += `Local: ${transfer.localPath}\n`;
        tooltip += `Remote: ${transfer.remotePath}\n`;
        tooltip += `Status: ${transfer.status}\n`;
        tooltip += `Progress: ${transfer.progress.toFixed(1)}%\n`;
        if (transfer.size > 0) {
            tooltip += `Size: ${formatFileSize(transfer.size)}\n`;
        }
        if (transfer.error) {
            tooltip += `Error: ${transfer.error}\n`;
        }
        return tooltip;
    }
}

/**
 * Tree data provider for Transfer Queue view
 */
export class FtpQueueProvider implements vscode.TreeDataProvider<QueueTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<QueueTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private queue: FtpQueue;

    constructor(queue: FtpQueue) {
        this.queue = queue;

        // Subscribe to queue changes
        this.queue.onQueueChange(() => this.refresh());
        this.queue.onProgress(() => this.refresh());
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: QueueTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(): Promise<QueueTreeItem[]> {
        const items = this.queue.getQueue();
        return items.map(item => new QueueTreeItem(item));
    }

    dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
