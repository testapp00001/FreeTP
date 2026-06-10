import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { FtpConfig, FtpProfile } from '../types';
import { logger } from '../utils/logger';
import { getWorkspaceRoot, showAutoDismissNotification } from '../utils/fileUtils';

const CONFIG_DIR = '.vscode';
const CONFIG_FILE_NAME = 'ftpconfig.json';
const OLD_CONFIG_FILE_NAME = '.ftpconfig.json';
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

        this.configPath = path.join(workspaceRoot, CONFIG_DIR, CONFIG_FILE_NAME);

        try {
            // Check for old config at root and offer migration
            const oldConfigPath = path.join(workspaceRoot, OLD_CONFIG_FILE_NAME);
            if (!fs.existsSync(this.configPath) && fs.existsSync(oldConfigPath)) {
                await this.migrateOldConfig(oldConfigPath, this.configPath);
            }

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
     * Migrate old .ftpconfig.json from root to .vscode/ftpconfig.json
     */
    private async migrateOldConfig(oldPath: string, newPath: string): Promise<void> {
        const migrate = await vscode.window.showInformationMessage(
            'FreeTP config found at project root. Move to .vscode/ftpconfig.json?',
            'Move', 'Keep Old Location'
        );

        if (migrate === 'Move') {
            try {
                const dir = path.dirname(newPath);
                if (!fs.existsSync(dir)) {
                    await fs.promises.mkdir(dir, { recursive: true });
                }
                await fs.promises.copyFile(oldPath, newPath);
                await fs.promises.unlink(oldPath);
                logger.info(`Migrated config from ${oldPath} to ${newPath}`);
                showAutoDismissNotification('FreeTP config moved to .vscode/ftpconfig.json');
            } catch (error) {
                logger.error('Failed to migrate config', error as Error);
                // Fall back to old path
                this.configPath = oldPath;
            }
        } else {
            // User chose to keep old location
            this.configPath = oldPath;
        }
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

        const configDir = path.join(workspaceRoot, CONFIG_DIR);
        if (!fs.existsSync(configDir)) {
            await fs.promises.mkdir(configDir, { recursive: true });
        }

        this.configPath = path.join(configDir, CONFIG_FILE_NAME);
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
     * Create profile with default values and open config for editing
     */
    async createProfileWithDefaults(name?: string): Promise<FtpProfile | undefined> {
        // Only ask for profile name if not provided
        if (!name) {
            name = await vscode.window.showInputBox({
                prompt: 'Profile name',
                placeHolder: 'My FTP Server',
                validateInput: (value) => {
                    if (!value.trim()) return 'Profile name is required';
                    if (this.getProfile(value)) return 'Profile with this name already exists';
                    return null;
                }
            });
        }
        if (!name) return undefined;

        const profile: FtpProfile = {
            name,
            host: 'ftp.example.com',
            port: 21,
            username: 'username',
            remotePath: '/',
            protocol: 'ftp',
            passive: true,
            autoConnect: false,
        };

        // Ensure config exists
        if (!this.config) {
            await this.initConfig();
        }

        // Save profile
        await this.saveProfile(profile, false);

        // Open config file for editing
        if (this.configPath) {
            const doc = await vscode.workspace.openTextDocument(this.configPath);
            const editor = await vscode.window.showTextDocument(doc);

            // Find the new profile in the document and reveal it
            const text = doc.getText();
            const profileIndex = text.indexOf(`"name": "${name}"`);
            if (profileIndex >= 0) {
                const pos = doc.positionAt(profileIndex);
                editor.selection = new vscode.Selection(pos, pos);
                editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
            }

            vscode.window.showInformationMessage(
                `Profile "${name}" created with defaults. Edit the config file to set your server details, then connect.`
            );
        }

        return profile;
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

    /**
     * Get profile for a specific folder path based on folder mappings
     */
    getProfileForFolder(relativePath: string): { profile: FtpProfile; folder: string } | undefined {
        const normalized = relativePath.replace(/\\/g, '/');

        // 1. Check profiles for matching context attribute
        const profiles = this.getAllProfiles();
        let bestContextMatch = '';
        const matchingProfiles: FtpProfile[] = [];

        for (const profile of profiles) {
            if (profile.context) {
                const context = profile.context.replace(/\\/g, '/');
                const isMatch = normalized === context || normalized.startsWith(context + '/');
                if (isMatch) {
                    if (context.length > bestContextMatch.length) {
                        bestContextMatch = context;
                        matchingProfiles.length = 0; // Clear shorter matches
                        matchingProfiles.push(profile);
                    } else if (context.length === bestContextMatch.length) {
                        matchingProfiles.push(profile);
                    }
                }
            }
        }

        // If we found matches via the profile context property
        if (matchingProfiles.length > 0) {
            const activeName = this.getActiveProfileName();
            const activeMatch = matchingProfiles.find(p => p.name === activeName);
            if (activeMatch) {
                return { profile: activeMatch, folder: bestContextMatch };
            }
            return { profile: matchingProfiles[0], folder: bestContextMatch };
        }

        // 2. Legacy folder mappings fallback
        if (this.config?.folderMappings) {
            // Find the most specific (longest) matching folder mapping
            let bestMatch = '';
            let bestProfileName = '';

            for (const [folder, profileName] of Object.entries(this.config.folderMappings)) {
                const isMatch = normalized === folder || normalized.startsWith(folder + '/');
                if (isMatch && folder.length > bestMatch.length) {
                    bestMatch = folder;
                    bestProfileName = profileName;
                }
            }

            if (bestProfileName) {
                const profile = this.getProfile(bestProfileName);
                if (profile) {
                    return { profile, folder: bestMatch };
                }
            }
        }

        return undefined;
    }

    /**
     * Resolve the remote path for a given local file/folder path, taking folder mappings into account.
     */
    resolveRemotePath(localPath: string, activeProfile: FtpProfile): string {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return activeProfile.remotePath;
        }

        const relativePath = path.relative(workspaceRoot, localPath).replace(/\\/g, '/');
        
        // Find if this path matches a folder mapping
        const mapping = this.getProfileForFolder(relativePath);
        if (mapping) {
            // It matches a folder mapping!
            // Calculate path of localPath relative to the mapped folder
            const mappedFolderFullPath = path.join(workspaceRoot, mapping.folder);
            const relativeToMappedFolder = path.relative(mappedFolderFullPath, localPath).replace(/\\/g, '/');
            return path.posix.join(mapping.profile.remotePath, relativeToMappedFolder);
        }

        // Default: relative to workspace root and active profile remote path
        return path.posix.join(activeProfile.remotePath, relativePath);
    }

    /**
     * Resolve the local path for a given remote file/folder path, taking folder mappings into account.
     */
    resolveLocalPath(remoteFilePath: string, activeProfile: FtpProfile): string {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return '';
        }

        // 1. Check if the active profile has a context defined
        if (activeProfile.context && activeProfile.remotePath) {
            const mappedRemote = activeProfile.remotePath;
            const isMatch = remoteFilePath === mappedRemote || 
                (mappedRemote === '/' && remoteFilePath.startsWith('/')) ||
                remoteFilePath.startsWith(mappedRemote.replace(/\/$/, '') + '/');
            
            if (isMatch) {
                const parentNorm = mappedRemote.replace(/\/$/, '');
                let relativePath = remoteFilePath.substring(parentNorm.length);
                if (relativePath.startsWith('/')) {
                    relativePath = relativePath.substring(1);
                }
                
                const contextClean = activeProfile.context.replace(/^\.?\//, '').replace(/\/$/, '');
                const relPathClean = relativePath.replace(/^\//, '');
                if (relPathClean === contextClean || relPathClean.startsWith(contextClean + '/')) {
                    relativePath = relPathClean.substring(contextClean.length);
                }
                
                if (relativePath.startsWith('/')) {
                    relativePath = relativePath.substring(1);
                }
                return path.join(workspaceRoot, activeProfile.context, relativePath);
            }
        }

        // 2. Legacy folder mappings check
        if (this.config?.folderMappings) {
            for (const [folder, profileName] of Object.entries(this.config.folderMappings)) {
                const profile = this.getProfile(profileName);
                if (profile && profile.remotePath) {
                    const mappedRemote = profile.remotePath;
                    const isMatch = remoteFilePath === mappedRemote || 
                        (mappedRemote === '/' && remoteFilePath.startsWith('/')) ||
                        remoteFilePath.startsWith(mappedRemote.replace(/\/$/, '') + '/');
                    
                    if (isMatch) {
                        const parentNorm = mappedRemote.replace(/\/$/, '');
                        let relativePath = remoteFilePath.substring(parentNorm.length);
                        if (relativePath.startsWith('/')) {
                            relativePath = relativePath.substring(1);
                        }
                        
                        const folderClean = folder.replace(/^\.?\//, '').replace(/\/$/, '');
                        const relPathClean = relativePath.replace(/^\//, '');
                        if (relPathClean === folderClean || relPathClean.startsWith(folderClean + '/')) {
                            relativePath = relPathClean.substring(folderClean.length);
                        }
                        
                        if (relativePath.startsWith('/')) {
                            relativePath = relativePath.substring(1);
                        }
                        return path.join(workspaceRoot, folder, relativePath);
                    }
                }
            }
        }

        // Default: relative to active profile remote path
        let relativePath = remoteFilePath;
        if (remoteFilePath.startsWith(activeProfile.remotePath)) {
            relativePath = remoteFilePath.substring(activeProfile.remotePath.length);
        }
        if (relativePath.startsWith('/')) {
            relativePath = relativePath.substring(1);
        }
        return path.join(workspaceRoot, relativePath);
    }

    /**
     * Set a folder-to-profile mapping
     */
    async setFolderMapping(folderPath: string, profileName: string): Promise<void> {
        if (!this.config) {
            await this.initConfig();
        }

        if (!this.config!.folderMappings) {
            this.config!.folderMappings = {};
        }

        this.config!.folderMappings[folderPath] = profileName;
        await this.saveWorkspaceConfig();
        logger.info(`Mapped folder "${folderPath}" to profile "${profileName}"`);
    }

    /**
     * Remove a folder mapping
     */
    async removeFolderMapping(folderPath: string): Promise<void> {
        if (!this.config?.folderMappings) {
            return;
        }

        delete this.config.folderMappings[folderPath];

        // Clean up empty object
        if (Object.keys(this.config.folderMappings).length === 0) {
            delete this.config.folderMappings;
        }

        await this.saveWorkspaceConfig();
        logger.info(`Removed folder mapping for "${folderPath}"`);
    }

    dispose(): void {
        this.profileChangeEmitter.dispose();
    }
}
