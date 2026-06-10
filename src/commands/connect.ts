import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { ProfileManager } from '../config/ProfileManager';
import { FtpProfile } from '../types';
import { logger } from '../utils/logger';
import { getWorkspaceRoot, showAutoDismissNotification } from '../utils/fileUtils';

/**
 * Register connect/disconnect commands
 */
export function registerConnectCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager,
    profileManager: ProfileManager,
    onConnect: () => void
): void {
    // Connect command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.connect', async () => {
            await connectCommand(connectionManager, profileManager, onConnect);
        })
    );

    // Disconnect command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.disconnect', async () => {
            await connectionManager.disconnect();
        })
    );

    // Switch profile command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.switchProfile', async () => {
            await switchProfileCommand(connectionManager, profileManager, onConnect);
        })
    );

    // Edit profile command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.editProfile', async () => {
            await editProfileCommand(profileManager);
        })
    );

    // Change password command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.changePassword', async () => {
            await changePasswordCommand(connectionManager, profileManager);
        })
    );

    // Map folder to profile command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.mapFolderToProfile', async (uri?: vscode.Uri) => {
            await mapFolderToProfileCommand(profileManager, uri);
        })
    );

    // Unmap folder command
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.unmapFolder', async () => {
            await unmapFolderCommand(profileManager);
        })
    );
}

async function connectCommand(
    connectionManager: FtpConnectionManager,
    profileManager: ProfileManager,
    onConnect: () => void
): Promise<void> {
    try {
        // Load workspace config
        await profileManager.loadWorkspaceConfig();
        
        const profiles = profileManager.getAllProfiles();
        
        if (profiles.length === 0) {
            // No profiles, create new one
            const createNew = await vscode.window.showInformationMessage(
                'No FTP profiles found. Create a new profile?',
                'Create Profile',
                'Cancel'
            );
            
            if (createNew === 'Create Profile') {
                const result = await createNewProfile(connectionManager, profileManager);
                if (result) {
                    onConnect();
                }
            }
            return;
        }

        // Show quick pick to select profile
        const items = profiles.map(p => ({
            label: p.name,
            description: `${p.username}@${p.host}:${p.port}`,
            detail: `Remote: ${p.remotePath}`,
            profile: p
        }));

        items.push({
            label: '$(add) Create New Profile',
            description: '',
            detail: 'Set up a new FTP connection',
            profile: null as any
        });

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select FTP profile to connect',
        });

        if (!selected) {
            return;
        }

        if (!selected.profile) {
            // Create new profile
            const result = await createNewProfile(connectionManager, profileManager);
            if (result) {
                onConnect();
            }
            return;
        }

        // Connect with selected profile
        const success = await connectionManager.connect(selected.profile);
        if (success) {
            await profileManager.setActiveProfile(selected.profile.name);
            onConnect();
        }
    } catch (error) {
        logger.error('Connect command failed', error as Error);
        vscode.window.showErrorMessage(`FreeTP: ${(error as Error).message}`);
    }
}

async function createNewProfile(
    connectionManager: FtpConnectionManager,
    profileManager: ProfileManager
): Promise<boolean> {
    const profile = await profileManager.createProfileWithDefaults();
    
    if (!profile) {
        return false;
    }

    // Don't auto-connect — user needs to edit the config file with real server details first
    return false;
}

async function switchProfileCommand(
    connectionManager: FtpConnectionManager,
    profileManager: ProfileManager,
    onConnect: () => void
): Promise<void> {
    await profileManager.loadWorkspaceConfig();
    const profiles = profileManager.getAllProfiles();
    
    if (profiles.length === 0) {
        showAutoDismissNotification('No FTP profiles configured');
        return;
    }

    const currentProfile = connectionManager.getProfile();
    
    const items = profiles.map(p => ({
        label: p.name,
        description: currentProfile?.name === p.name ? '(Current)' : '',
        detail: `${p.username}@${p.host}:${p.port}`,
        profile: p
    }));

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select profile to switch to',
    });

    if (!selected || selected.profile.name === currentProfile?.name) {
        return;
    }

    // Disconnect first if connected
    if (connectionManager.isConnected) {
        await connectionManager.disconnect();
    }

    // Connect with new profile
    const success = await connectionManager.connect(selected.profile);
    if (success) {
        await profileManager.setActiveProfile(selected.profile.name);
        onConnect();
    }
}

async function editProfileCommand(profileManager: ProfileManager): Promise<void> {
    await profileManager.loadWorkspaceConfig();
    const profiles = profileManager.getAllProfiles();
    
    if (profiles.length === 0) {
        showAutoDismissNotification('No FTP profiles to edit');
        return;
    }

    const items = [
        ...profiles.map(p => ({
            label: p.name,
            detail: `${p.username}@${p.host}:${p.port}`,
            profile: p
        })),
        {
            label: '$(trash) Delete Profile',
            detail: 'Remove a profile',
            profile: null as any
        }
    ];

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select profile to edit',
    });

    if (!selected) {
        return;
    }

    if (!selected.profile) {
        // Delete profile
        const toDelete = await vscode.window.showQuickPick(
            profiles.map(p => ({ label: p.name, profile: p })),
            { placeHolder: 'Select profile to delete' }
        );
        
        if (toDelete) {
            const confirm = await vscode.window.showWarningMessage(
                `Delete profile "${toDelete.label}"?`,
                'Delete',
                'Cancel'
            );
            
            if (confirm === 'Delete') {
                await profileManager.deleteProfile(toDelete.label);
                showAutoDismissNotification(`Deleted profile: ${toDelete.label}`);
            }
        }
        return;
    }

    // Edit profile - for now, just show current settings
    const profile = selected.profile;
    const choice = await vscode.window.showQuickPick([
        { label: 'Host', description: profile.host },
        { label: 'Port', description: profile.port.toString() },
        { label: 'Username', description: profile.username },
        { label: 'Remote Path', description: profile.remotePath },
        { label: 'Protocol', description: profile.protocol.toUpperCase() },
        { label: 'Context', description: profile.context || '' },
    ], {
        placeHolder: `Edit ${profile.name} - select field to change`
    });

    if (!choice) {
        return;
    }

    const newValue = await vscode.window.showInputBox({
        prompt: `New value for ${choice.label}`,
        value: choice.description,
    });

    if (newValue === undefined) {
        return;
    }

    // Update the field
    switch (choice.label) {
        case 'Host':
            profile.host = newValue;
            break;
        case 'Port':
            profile.port = parseInt(newValue) || 21;
            break;
        case 'Username':
            profile.username = newValue;
            break;
        case 'Remote Path':
            profile.remotePath = newValue;
            break;
        case 'Protocol':
            profile.protocol = newValue.toLowerCase() as 'ftp' | 'ftps';
            break;
        case 'Context':
            if (newValue.trim() === '') {
                delete profile.context;
            } else {
                profile.context = newValue.trim();
            }
            break;
    }

    await profileManager.saveProfile(profile, false);
    showAutoDismissNotification(`Updated ${choice.label} for ${profile.name}`);
}

/**
 * Change password for a profile
 */
async function changePasswordCommand(
    connectionManager: FtpConnectionManager,
    profileManager: ProfileManager
): Promise<void> {
    await profileManager.loadWorkspaceConfig();
    const profiles = profileManager.getAllProfiles();

    if (profiles.length === 0) {
        showAutoDismissNotification('No FTP profiles configured');
        return;
    }

    const selected = await vscode.window.showQuickPick(
        profiles.map(p => ({
            label: p.name,
            detail: `${p.username}@${p.host}:${p.port}`,
            profile: p
        })),
        { placeHolder: 'Select profile to change password' }
    );

    if (!selected) {
        return;
    }

    const newPassword = await vscode.window.showInputBox({
        prompt: `Enter new password for ${selected.profile.name}`,
        password: true,
        ignoreFocusOut: true,
        validateInput: (value) => !value ? 'Password cannot be empty' : null
    });

    if (!newPassword) {
        return;
    }

    await connectionManager.storePassword(selected.profile.name, newPassword);
    showAutoDismissNotification(`Password updated for ${selected.profile.name}`);
}

/**
 * Map a workspace folder to a specific FTP profile
 */
async function mapFolderToProfileCommand(
    profileManager: ProfileManager,
    uri?: vscode.Uri
): Promise<void> {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
        vscode.window.showErrorMessage('No workspace folder open');
        return;
    }

    await profileManager.loadWorkspaceConfig();
    const profiles = profileManager.getAllProfiles();

    if (profiles.length === 0) {
        showAutoDismissNotification('No FTP profiles configured. Create a profile first.');
        return;
    }

    // Get the folder path
    let folderPath: string | undefined;

    if (uri) {
        folderPath = path.relative(workspaceRoot, uri.fsPath).replace(/\\/g, '/');
    } else {
        // Let user pick a folder from workspace
        const folders = await vscode.window.showOpenDialog({
            canSelectFiles: false,
            canSelectFolders: true,
            canSelectMany: false,
            defaultUri: vscode.Uri.file(workspaceRoot),
            title: 'Select folder to map to a profile'
        });

        if (!folders || folders.length === 0) {
            return;
        }

        folderPath = path.relative(workspaceRoot, folders[0].fsPath).replace(/\\/g, '/');
    }

    if (!folderPath || folderPath.startsWith('..')) {
        vscode.window.showErrorMessage('Selected folder must be within the workspace');
        return;
    }

    // Select profile
    const selected = await vscode.window.showQuickPick(
        profiles.map(p => ({
            label: p.name,
            detail: `${p.username}@${p.host}:${p.port} → ${p.remotePath}`,
            profile: p
        })),
        { placeHolder: `Select profile to map to "${folderPath}"` }
    );

    if (!selected) {
        return;
    }

    await profileManager.setFolderMapping(folderPath, selected.profile.name);
    showAutoDismissNotification(`Mapped "${folderPath}" → profile "${selected.profile.name}"`);
}

/**
 * Remove a folder-to-profile mapping
 */
async function unmapFolderCommand(profileManager: ProfileManager): Promise<void> {
    await profileManager.loadWorkspaceConfig();
    const config = profileManager.getConfig();
    
    if (!config?.folderMappings || Object.keys(config.folderMappings).length === 0) {
        showAutoDismissNotification('No folder mappings configured');
        return;
    }

    const items = Object.entries(config.folderMappings).map(([folder, profileName]) => ({
        label: folder,
        description: `→ ${profileName}`,
    }));

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select mapping to remove'
    });

    if (!selected) {
        return;
    }

    await profileManager.removeFolderMapping(selected.label);
    showAutoDismissNotification(`Removed mapping for "${selected.label}"`);
}
