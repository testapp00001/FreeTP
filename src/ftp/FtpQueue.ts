import * as vscode from 'vscode';
import { FtpClient } from './FtpClient';
import { FtpConnectionManager } from './FtpConnectionManager';
import { TransferItem, TransferHistoryItem } from '../types';
import { logger } from '../utils/logger';
import { generateId, formatFileSize, formatDuration } from '../utils/fileUtils';

/**
 * High-performance transfer queue with parallel connections
 */
export class FtpQueue {
    private static instance: FtpQueue;
    private queue: TransferItem[] = [];
    private history: TransferHistoryItem[] = [];
    private isRunning = false;
    private isPaused = false;
    private activeTransfers = 0;
    private connectionManager: FtpConnectionManager;
    private clients: FtpClient[] = [];
    
    private queueChangeEmitter = new vscode.EventEmitter<TransferItem[]>();
    private historyChangeEmitter = new vscode.EventEmitter<TransferHistoryItem[]>();
    private progressEmitter = new vscode.EventEmitter<TransferItem>();
    
    public readonly onQueueChange = this.queueChangeEmitter.event;
    public readonly onHistoryChange = this.historyChangeEmitter.event;
    public readonly onProgress = this.progressEmitter.event;

    private maxHistory = 100;

    private constructor(connectionManager: FtpConnectionManager) {
        this.connectionManager = connectionManager;
    }

    static getInstance(connectionManager?: FtpConnectionManager): FtpQueue {
        if (!FtpQueue.instance) {
            if (!connectionManager) {
                throw new Error('FtpQueue not initialized');
            }
            FtpQueue.instance = new FtpQueue(connectionManager);
        }
        return FtpQueue.instance;
    }

    /**
     * Add upload to queue
     */
    addUpload(localPath: string, remotePath: string, size: number = 0): TransferItem {
        const item: TransferItem = {
            id: generateId(),
            type: 'upload',
            localPath,
            remotePath,
            status: 'pending',
            progress: 0,
            size,
            transferredBytes: 0,
            retryCount: 0,
        };
        
        this.queue.push(item);
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info(`Added upload to queue: ${localPath}`);
        
        this.processQueue();
        return item;
    }

    /**
     * Add download to queue
     */
    addDownload(remotePath: string, localPath: string, size: number = 0): TransferItem {
        const item: TransferItem = {
            id: generateId(),
            type: 'download',
            localPath,
            remotePath,
            status: 'pending',
            progress: 0,
            size,
            transferredBytes: 0,
            retryCount: 0,
        };
        
        this.queue.push(item);
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info(`Added download to queue: ${remotePath}`);
        
        this.processQueue();
        return item;
    }

    /**
     * Add multiple uploads
     */
    addUploads(items: { localPath: string; remotePath: string; size?: number }[]): TransferItem[] {
        const transfers: TransferItem[] = items.map(item => ({
            id: generateId(),
            type: 'upload' as const,
            localPath: item.localPath,
            remotePath: item.remotePath,
            status: 'pending' as const,
            progress: 0,
            size: item.size || 0,
            transferredBytes: 0,
            retryCount: 0,
        }));
        
        this.queue.push(...transfers);
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info(`Added ${transfers.length} uploads to queue`);
        
        this.processQueue();
        return transfers;
    }

    /**
     * Add multiple downloads
     */
    addDownloads(items: { remotePath: string; localPath: string; size?: number }[]): TransferItem[] {
        const transfers: TransferItem[] = items.map(item => ({
            id: generateId(),
            type: 'download' as const,
            localPath: item.localPath,
            remotePath: item.remotePath,
            status: 'pending' as const,
            progress: 0,
            size: item.size || 0,
            transferredBytes: 0,
            retryCount: 0,
        }));
        
        this.queue.push(...transfers);
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info(`Added ${transfers.length} downloads to queue`);
        
        this.processQueue();
        return transfers;
    }

    /**
     * Process queue with parallel connections
     */
    private async processQueue(): Promise<void> {
        if (this.isRunning || this.isPaused) {
            return;
        }
        
        const config = vscode.workspace.getConfiguration('freetp');
        const maxParallel = config.get<number>('parallelConnections', 3);
        
        this.isRunning = true;
        await vscode.commands.executeCommand('setContext', 'freetp.queueRunning', true);
        
        // Process items in parallel
        while (this.queue.some(item => item.status === 'pending') && !this.isPaused) {
            // Get pending items up to max parallel
            const pending = this.queue.filter(item => item.status === 'pending');
            const toProcess = pending.slice(0, maxParallel - this.activeTransfers);
            
            if (toProcess.length === 0) {
                // Wait for active transfers to complete
                await new Promise(resolve => setTimeout(resolve, 100));
                continue;
            }
            
            // Start transfers
            const promises = toProcess.map(item => this.processItem(item));
            await Promise.allSettled(promises);
        }
        
        this.isRunning = false;
        await vscode.commands.executeCommand('setContext', 'freetp.queueRunning', false);
        
        // Show completion notification
        const config2 = vscode.workspace.getConfiguration('freetp');
        if (config2.get<boolean>('showTransferNotifications', true)) {
            const completed = this.queue.filter(item => item.status === 'completed').length;
            const failed = this.queue.filter(item => item.status === 'failed').length;
            
            if (completed > 0 || failed > 0) {
                const message = `FreeTP: ${completed} completed, ${failed} failed`;
                if (failed > 0) {
                    vscode.window.showWarningMessage(message);
                } else {
                    vscode.window.showInformationMessage(message);
                }
            }
        }
        
        // Clean up completed items
        this.cleanupQueue();
    }

    /**
     * Process a single transfer item
     */
    private async processItem(item: TransferItem): Promise<void> {
        this.activeTransfers++;
        item.status = 'transferring';
        item.startTime = new Date();
        this.progressEmitter.fire(item);
        
        try {
            await this.connectionManager.withConnection(async (client) => {
                if (item.type === 'upload') {
                    await client.uploadFile(
                        item.localPath,
                        item.remotePath,
                        (progress, bytes) => {
                            item.progress = progress;
                            item.transferredBytes = bytes;
                            this.progressEmitter.fire(item);
                        }
                    );
                } else {
                    await client.downloadFile(
                        item.remotePath,
                        item.localPath,
                        (progress, bytes) => {
                            item.progress = progress;
                            item.transferredBytes = bytes;
                            this.progressEmitter.fire(item);
                        }
                    );
                }
            });
            
            item.status = 'completed';
            item.progress = 100;
            item.endTime = new Date();
            
            // Add to history
            this.addToHistory(item, true);
            
        } catch (error) {
            const err = error as Error;
            item.error = err.message;
            item.retryCount++;
            
            if (item.retryCount < 3) {
                // Retry
                item.status = 'pending';
                logger.warn(`Retrying transfer (${item.retryCount}/3): ${item.localPath}`);
            } else {
                item.status = 'failed';
                item.endTime = new Date();
                this.addToHistory(item, false);
                logger.error(`Transfer failed: ${item.localPath}`, err);
            }
        }
        
        this.activeTransfers--;
        this.progressEmitter.fire(item);
        this.queueChangeEmitter.fire([...this.queue]);
    }

    /**
     * Add completed transfer to history
     */
    private addToHistory(item: TransferItem, success: boolean): void {
        const historyItem: TransferHistoryItem = {
            id: item.id,
            type: item.type,
            localPath: item.localPath,
            remotePath: item.remotePath,
            size: item.size,
            timestamp: new Date(),
            duration: item.endTime && item.startTime 
                ? item.endTime.getTime() - item.startTime.getTime() 
                : 0,
            success,
            error: item.error,
        };
        
        this.history.unshift(historyItem);
        
        // Limit history size
        if (this.history.length > this.maxHistory) {
            this.history.pop();
        }
        
        this.historyChangeEmitter.fire([...this.history]);
    }

    /**
     * Clean up completed/failed items from queue
     */
    private cleanupQueue(): void {
        this.queue = this.queue.filter(
            item => item.status !== 'completed' && item.status !== 'failed'
        );
        this.queueChangeEmitter.fire([...this.queue]);
    }

    /**
     * Pause queue processing
     */
    pause(): void {
        this.isPaused = true;
        this.queue.forEach(item => {
            if (item.status === 'pending') {
                item.status = 'paused';
            }
        });
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info('Queue paused');
    }

    /**
     * Resume queue processing
     */
    resume(): void {
        this.isPaused = false;
        this.queue.forEach(item => {
            if (item.status === 'paused') {
                item.status = 'pending';
            }
        });
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info('Queue resumed');
        this.processQueue();
    }

    /**
     * Clear all pending items
     */
    clear(): void {
        this.queue = this.queue.filter(item => item.status === 'transferring');
        this.queueChangeEmitter.fire([...this.queue]);
        logger.info('Queue cleared');
    }

    /**
     * Remove specific item from queue
     */
    remove(id: string): void {
        const index = this.queue.findIndex(item => item.id === id);
        if (index !== -1 && this.queue[index].status !== 'transferring') {
            this.queue.splice(index, 1);
            this.queueChangeEmitter.fire([...this.queue]);
        }
    }

    /**
     * Get queue items
     */
    getQueue(): TransferItem[] {
        return [...this.queue];
    }

    /**
     * Get history items
     */
    getHistory(): TransferHistoryItem[] {
        return [...this.history];
    }

    /**
     * Clear history
     */
    clearHistory(): void {
        this.history = [];
        this.historyChangeEmitter.fire([]);
    }

    dispose(): void {
        this.queueChangeEmitter.dispose();
        this.historyChangeEmitter.dispose();
        this.progressEmitter.dispose();
    }
}
