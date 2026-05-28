import * as vscode from 'vscode';
import { FtpClient } from './FtpClient';
import { FtpProfile, ConnectionStatus } from '../types';
import { logger } from '../utils/logger';
import { clearTimeout } from 'node:timers';
import { setTimeout } from 'node:timers/promises';

/**
 * Manages FTP connections and credentials
 */
export class FtpConnectionManager {
    private static instance: FtpConnectionManager;
    private client: FtpClient;
    private context: vscode.ExtensionContext;
    private currentProfile: FtpProfile | null = null;
    private lastConnectedProfile: FtpProfile | null = null;
    private inactivityTimeout: any = null;
    private _status: ConnectionStatus = 'disconnected';
    private statusChangeEmitter = new vscode.EventEmitter<ConnectionStatus>();
    private reconnectAttempts = 0;
    private maxReconnectAttempts = 3;
    
    // Mutex lock for serializing FTP operations
    private operationLock: Promise<void> = Promise.resolve();
    private isOperationInProgress = false;

    public readonly onStatusChange = this.statusChangeEmitter.event;

    private constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.client = new FtpClient();
    }

    static getInstance(context?: vscode.ExtensionContext): FtpConnectionManager {
        if (!FtpConnectionManager.instance) {
            if (!context) {
                throw new Error('FtpConnectionManager not initialized');
            }
            FtpConnectionManager.instance = new FtpConnectionManager(context);
        }
        return FtpConnectionManager.instance;
    }

    get status(): ConnectionStatus {
        return this._status;
    }

    get isConnected(): boolean {
        return this._status === 'connected' && this.client.isConnected;
    }

    getClient(): FtpClient {
        return this.client;
    }

    getProfile(): FtpProfile | null {
        return this.currentProfile;
    }

    getLastConnectedProfile(): FtpProfile | null {
        return this.lastConnectedProfile;
    }

    /**
     * Store password securely
     */
    async storePassword(profileName: string, password: string): Promise<void> {
        const key = `freetp.password.${profileName}`;
        await this.context.secrets.store(key, password);
        logger.info(`Password stored for profile: ${profileName}`);
    }

    /**
     * Get stored password
     */
    async getPassword(profileName: string): Promise<string | undefined> {
        const key = `freetp.password.${profileName}`;
        return await this.context.secrets.get(key);
    }

    /**
     * Delete stored password
     */
    async deletePassword(profileName: string): Promise<void> {
        const key = `freetp.password.${profileName}`;
        await this.context.secrets.delete(key);
        logger.info(`Password deleted for profile: ${profileName}`);
    }

    /**
     * Connect to FTP server
     */
    async connect(profile: FtpProfile, password?: string): Promise<boolean> {
        try {
            this.setStatus('connecting');
            
            // Get password if not provided
            let pwd = password;
            if (!pwd) {
                pwd = await this.getPassword(profile.name);
            }
            
            if (!pwd) {
                // Prompt for password
                pwd = await vscode.window.showInputBox({
                    prompt: `Enter password for ${profile.username}@${profile.host}`,
                    password: true,
                    ignoreFocusOut: true,
                });
                
                if (!pwd) {
                    this.setStatus('disconnected');
                    return false;
                }
                
                // Store password for future use
                await this.storePassword(profile.name, pwd);
            }
            
            await this.client.connect(profile, pwd);
            this.currentProfile = profile;
            this.lastConnectedProfile = profile;
            this.reconnectAttempts = 0;
            this.setStatus('connected');
            this.resetInactivityTimer();
            
            // Set context for menu visibility
            await vscode.commands.executeCommand('setContext', 'freetp.connected', true);
            
            vscode.window.showInformationMessage(`FreeTP: Connected to ${profile.host}`);
            return true;
        } catch (error) {
            this.setStatus('error');
            const err = error as Error;
            vscode.window.showErrorMessage(`FreeTP: Connection failed - ${err.message}`);
            logger.error('Connection failed', err);
            return false;
        }
    }

    /**
     * Disconnect from server
     */
    async disconnect(): Promise<void> {
        try {
            if (this.inactivityTimeout) {
                global.clearTimeout(this.inactivityTimeout);
                this.inactivityTimeout = null;
            }
            await this.client.disconnect();
            this.currentProfile = null;
            this.setStatus('disconnected');
            
            await vscode.commands.executeCommand('setContext', 'freetp.connected', false);
            
            vscode.window.showInformationMessage('FreeTP: Disconnected');
        } catch (error) {
            logger.error('Disconnect error', error as Error);
        }
    }

    /**
     * Attempt to reconnect
     */
    async reconnect(): Promise<boolean> {
        const config = vscode.workspace.getConfiguration('freetp');
        const autoReconnect = config.get<boolean>('autoReconnect', true);
        const profileToReconnect = this.currentProfile || this.lastConnectedProfile;
        
        if (!autoReconnect || !profileToReconnect) {
            return false;
        }
        
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            logger.warn('Max reconnect attempts reached');
            this.setStatus('error');
            return false;
        }
        
        this.reconnectAttempts++;
        logger.info(`Reconnect attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} to "${profileToReconnect.name}"`);
        
        return await this.connect(profileToReconnect);
    }

    /**
     * Check if an operation is currently in progress
     */
    get isBusy(): boolean {
        return this.isOperationInProgress;
    }

    /**
     * Reset inactivity timer for auto-disconnection
     */
    private resetInactivityTimer(): void {
        if (this.inactivityTimeout) {
            global.clearTimeout(this.inactivityTimeout);
            this.inactivityTimeout = null;
        }

        const config = vscode.workspace.getConfiguration('freetp');
        const minutes = config.get<number>('autoDisconnectInterval', 3);
        
        if (minutes > 0 && this.isConnected) {
            this.inactivityTimeout = global.setTimeout(() => {
                logger.info(`Inactivity timeout reached (${minutes}m). Disconnecting...`);
                this.disconnect();
            }, minutes * 60 * 1000);
        }
    }

    /**
     * Execute operation with mutex lock and auto-reconnect/auto-switching.
     * This ensures only one FTP operation runs at a time and automatically
     * routes requests to the correct active profile.
     */
    async withConnection<T>(operation: (client: FtpClient) => Promise<T>, targetProfile?: FtpProfile): Promise<T> {
        // Wait for any pending operation to complete
        await this.operationLock;
        
        // Create a new lock for this operation
        let releaseLock: () => void;
        this.operationLock = new Promise<void>(resolve => {
            releaseLock = resolve;
        });
        this.isOperationInProgress = true;
        
        try {
            const profileToUse = targetProfile || this.currentProfile || this.lastConnectedProfile;
            
            if (!profileToUse) {
                throw new Error('Not connected to FTP server (no profile active)');
            }

            // Check if we need to establish a new connection or switch profiles
            if (!this.isConnected || this.currentProfile?.name !== profileToUse.name) {
                // If switching profiles, disconnect first
                if (this.isConnected && this.currentProfile?.name !== profileToUse.name) {
                    logger.info(`Switching FTP connection from "${this.currentProfile?.name}" to "${profileToUse.name}"`);
                    await this.client.disconnect();
                    this.currentProfile = null;
                    this.setStatus('disconnected');
                }
                
                logger.info(`Establishing FTP connection to profile "${profileToUse.name}"...`);
                const connected = await this.connect(profileToUse);
                if (!connected) {
                    throw new Error(`Failed to connect to FTP server with profile "${profileToUse.name}"`);
                }
            }
            
            try {
                const result = await operation(this.client);
                this.resetInactivityTimer();
                return result;
            } catch (error) {
                // Try to reconnect once on failure
                if (profileToUse && (error as Error).message?.includes('closed')) {
                    const reconnected = await this.reconnect();
                    if (reconnected) {
                        const result = await operation(this.client);
                        this.resetInactivityTimer();
                        return result;
                    }
                }
                throw error;
            }
        } finally {
            this.isOperationInProgress = false;
            releaseLock!();
        }
    }

    private setStatus(status: ConnectionStatus): void {
        this._status = status;
        this.statusChangeEmitter.fire(status);
    }

    dispose(): void {
        if (this.inactivityTimeout) {
            global.clearTimeout(this.inactivityTimeout);
        }
        this.client.disconnect();
        this.statusChangeEmitter.dispose();
    }
}
