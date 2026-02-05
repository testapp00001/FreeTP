import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { FtpConfig, FtpProfile } from '../types';
import { logger } from '../utils/logger';
import { getWorkspaceRoot } from '../utils/fileUtils';

const CONFIG_FILE_NAME = '.ftpconfig.json';
const DEFAULT_CONFIG_VERSION = '1.0.0';

/**
 * Manages FTP profiles and configuration
 */
export class ProfileManager {
    private static instance: ProfileManager;
    private config: FtpConfig | null = null;
    private configPath: string | null = null;
    private globalProfiles: FtpProfile[] = [];
    private context: vscode.ExtensionContext;
    
    private profileChangeEmitter = new vscode.EventEmitter<FtpProfile[]>();
    public readonly onProfileChange = this.profileChangeEmitter.event;

    private constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.loadGlobalProfiles();
    }

    static getInstance(context?: vscode.ExtensionContext): ProfileManager {
        if (!ProfileManager.instance) {
            if (!context) {
                throw new Error('ProfileManager not initialized');
            }
            ProfileManager.instance = new ProfileManager(context);
        }
        return ProfileManager.instance;
    }

    /**
     * Load workspace configuration
     */
    async loadWorkspaceConfig(): Promise<FtpConfig | null> {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return null;
        }

        this.configPath = path.join(workspaceRoot, CONFIG_FILE_NAME);

        try {
            if (fs.existsSync(this.configPath)) {
                const content = await fs.promises.readFile(this.configPath, 'utf-8');
                this.config = JSON.parse(content) as FtpConfig;
                logger.info(`Loaded config from ${this.configPath}`);
                return this.config;
            }
        } catch (error) {
            logger.error('Failed to load config', error as Error);
        }

        return null;
    }

    /**
     * Save workspace configuration
     */
    async saveWorkspaceConfig(): Promise<void> {
        if (!this.configPath || !this.config) {
            return;
        }

        try {
            const content = JSON.stringify(this.config, null, 2);
            await fs.promises.writeFile(this.configPath, content, 'utf-8');
            logger.info(`Saved config to ${this.configPath}`);
        } catch (error) {
            logger.error('Failed to save config', error as Error);
            throw error;
        }
    }

    /**
     * Initialize new configuration
     */
    async initConfig(): Promise<FtpConfig> {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            throw new Error('No workspace folder open');
        }

        this.configPath = path.join(workspaceRoot, CONFIG_FILE_NAME);
        this.config = {
            version: DEFAULT_CONFIG_VERSION,
            profiles: [],
        };

        await this.saveWorkspaceConfig();
        return this.config;
    }

    /**
     * Get all profiles (workspace + global)
     */
    getAllProfiles(): FtpProfile[] {
        const workspaceProfiles = this.config?.profiles || [];
        return [...workspaceProfiles, ...this.globalProfiles];
    }

    /**
     * Get profile by name
     */
    getProfile(name: string): FtpProfile | undefined {
        return this.getAllProfiles().find(p => p.name === name);
    }

    /**
     * Get active profile name
     */
    getActiveProfileName(): string | undefined {
        return this.config?.activeProfile;
    }

    /**
     * Set active profile
     */
    async setActiveProfile(name: string): Promise<void> {
        if (!this.config) {
            await this.initConfig();
        }
        
        this.config!.activeProfile = name;
        await this.saveWorkspaceConfig();
        this.profileChangeEmitter.fire(this.getAllProfiles());
    }

    /**
     * Add or update a profile
     */
    async saveProfile(profile: FtpProfile, isGlobal: boolean = false): Promise<void> {
        if (isGlobal) {
            const index = this.globalProfiles.findIndex(p => p.name === profile.name);
            if (index >= 0) {
                this.globalProfiles[index] = profile;
            } else {
                this.globalProfiles.push(profile);
            }
            await this.saveGlobalProfiles();
        } else {
            if (!this.config) {
                await this.initConfig();
            }

            const index = this.config!.profiles.findIndex(p => p.name === profile.name);
            if (index >= 0) {
                this.config!.profiles[index] = profile;
            } else {
                this.config!.profiles.push(profile);
            }
            await this.saveWorkspaceConfig();
        }

        this.profileChangeEmitter.fire(this.getAllProfiles());
        logger.info(`Saved profile: ${profile.name}`);
    }

    /**
     * Delete a profile
     */
    async deleteProfile(name: string): Promise<void> {
        // Check workspace profiles
        if (this.config) {
            const index = this.config.profiles.findIndex(p => p.name === name);
            if (index >= 0) {
                this.config.profiles.splice(index, 1);
                if (this.config.activeProfile === name) {
                    this.config.activeProfile = undefined;
                }
                await this.saveWorkspaceConfig();
                this.profileChangeEmitter.fire(this.getAllProfiles());
                logger.info(`Deleted workspace profile: ${name}`);
                return;
            }
        }

        // Check global profiles
        const globalIndex = this.globalProfiles.findIndex(p => p.name === name);
        if (globalIndex >= 0) {
            this.globalProfiles.splice(globalIndex, 1);
            await this.saveGlobalProfiles();
            this.profileChangeEmitter.fire(this.getAllProfiles());
            logger.info(`Deleted global profile: ${name}`);
        }
    }

    /**
     * Create profile from user input
     */
    async createProfileFromInput(): Promise<FtpProfile | undefined> {
        // Profile name
        const name = await vscode.window.showInputBox({
            prompt: 'Profile name',
            placeHolder: 'My FTP Server',
            validateInput: (value) => {
                if (!value.trim()) return 'Profile name is required';
                if (this.getProfile(value)) return 'Profile with this name already exists';
                return null;
            }
        });
        if (!name) return undefined;

        // Host
        const host = await vscode.window.showInputBox({
            prompt: 'FTP Host',
            placeHolder: 'ftp.example.com',
            validateInput: (value) => !value.trim() ? 'Host is required' : null
        });
        if (!host) return undefined;

        // Port
        const portStr = await vscode.window.showInputBox({
            prompt: 'FTP Port',
            value: '21',
            validateInput: (value) => {
                const port = parseInt(value);
                if (isNaN(port) || port < 1 || port > 65535) {
                    return 'Invalid port number';
                }
                return null;
            }
        });
        if (!portStr) return undefined;
        const port = parseInt(portStr);

        // Protocol
        const protocol = await vscode.window.showQuickPick(
            [
                { label: 'FTP', value: 'ftp', description: 'Standard FTP (unencrypted)' },
                { label: 'FTPS', value: 'ftps', description: 'FTP over TLS (secure)' },
            ],
            { placeHolder: 'Select protocol' }
        );
        if (!protocol) return undefined;

        // Username
        const username = await vscode.window.showInputBox({
            prompt: 'Username',
            placeHolder: 'username',
            validateInput: (value) => !value.trim() ? 'Username is required' : null
        });
        if (!username) return undefined;

        // Password (will be stored securely)
        const password = await vscode.window.showInputBox({
            prompt: 'Password',
            password: true,
            ignoreFocusOut: true
        });

        // Remote path
        const remotePath = await vscode.window.showInputBox({
            prompt: 'Remote path (root folder on server)',
            value: '/',
            placeHolder: '/var/www/html'
        });
        if (remotePath === undefined) return undefined;

        // Passive mode
        const passiveMode = await vscode.window.showQuickPick(
            [
                { label: 'Passive Mode', value: true, description: 'Recommended for most firewalls' },
                { label: 'Active Mode', value: false, description: 'May not work behind NAT' },
            ],
            { placeHolder: 'Select connection mode' }
        );
        if (!passiveMode) return undefined;

        const profile: FtpProfile = {
            name,
            host,
            port,
            username,
            remotePath: remotePath || '/',
            protocol: protocol.value as 'ftp' | 'ftps',
            passive: passiveMode.value,
            autoConnect: false,
        };

        return { ...profile, password } as FtpProfile & { password?: string };
    }

    /**
     * Load global profiles from extension storage
     */
    private loadGlobalProfiles(): void {
        const stored = this.context.globalState.get<FtpProfile[]>('globalProfiles', []);
        this.globalProfiles = stored;
    }

    /**
     * Save global profiles to extension storage
     */
    private async saveGlobalProfiles(): Promise<void> {
        await this.context.globalState.update('globalProfiles', this.globalProfiles);
    }

    /**
     * Check if config file exists
     */
    hasConfig(): boolean {
        return this.config !== null;
    }

    /**
     * Get config
     */
    getConfig(): FtpConfig | null {
        return this.config;
    }

    dispose(): void {
        this.profileChangeEmitter.dispose();
    }
}
