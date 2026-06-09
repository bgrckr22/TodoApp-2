import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

export interface AppConfig {
    inputStyle: string;
    colorScheme: string;
    theme: string;
    ripple: boolean;
    menuMode: string;
    scale: number;
}

interface LayoutState {
    staticMenuDesktopInactive: boolean;
    overlayMenuActive: boolean;
    profileSidebarVisible: boolean;
    configSidebarVisible: boolean;
    staticMenuMobileActive: boolean;
    menuHoverActive: boolean;
}

@Injectable({
    providedIn: 'root',
})
export class LayoutService {
    private editorDocSubject = new BehaviorSubject<any | null>(null);
    editorDoc$ = this.editorDocSubject.asObservable();

    config: AppConfig = {
        ripple: false,
        inputStyle: 'outlined',
        menuMode: 'static',
        colorScheme: 'light',
        theme: 'lara-light-indigo',
        scale: 14,
    };

    state: LayoutState = {
        staticMenuDesktopInactive: false,
        overlayMenuActive: false,
        profileSidebarVisible: false,
        configSidebarVisible: false,
        staticMenuMobileActive: false,
        menuHoverActive: false
    };

    private configUpdate = new Subject<AppConfig>();

    private overlayOpen = new Subject<any>();

    configUpdate$ = this.configUpdate.asObservable();

    overlayOpen$ = this.overlayOpen.asObservable();

    onMenuToggle() {
        if (this.isOverlay()) {
            this.state.overlayMenuActive = !this.state.overlayMenuActive;
            if (this.state.overlayMenuActive) {
                this.overlayOpen.next(null);
            }
        }

        if (this.isDesktop()) {
            this.state.staticMenuDesktopInactive = !this.state.staticMenuDesktopInactive;
        }
        else {
            this.state.staticMenuMobileActive = !this.state.staticMenuMobileActive;

            if (this.state.staticMenuMobileActive) {
                this.overlayOpen.next(null);
            }
        }
    }
    projectModal: {
        type: 'project' | 'board';
        mode: 'create' | 'edit' | 'settings';

        projectId?: string;
        boardId?: string;

        data?: any;
    } | null = null;

    openCreateProjectModal() {
        this.projectModal = {
            type: 'project',
            mode: 'create'
        };
    }

    openEditProjectModal(project: any) {
        this.projectModal = {
            type: 'project',
            mode: 'edit',
            projectId: project.id,
            data: project
        };
    }

    openProjectSettingsModal(project: any) {
        this.projectModal = {
            type: 'project',
            mode: 'settings',
            projectId: project.id,
            data: project
        };
    }

    openCreateBoardModal(projectId: string) {
        this.projectModal = {
            type: 'board',
            mode: 'create',
            projectId
        };
    }

    openEditBoardModal(board: any, projectId: string) {
        this.projectModal = {
            type: 'board',
            mode: 'edit',
            projectId,
            boardId: board.id,
            data: board
        };
    }

    closeProjectModal() {
        this.projectModal = null;
    }

    // sync erişim (template için)
    get editorDoc() {
        return this.editorDocSubject.value;
    }

    openEditor(doc: any) {
        this.editorDocSubject.next(doc);
    }

    closeEditor() {
        this.editorDocSubject.next(null);
    }
    showProfileSidebar() {
        this.state.profileSidebarVisible = !this.state.profileSidebarVisible;
        if (this.state.profileSidebarVisible) {
            this.overlayOpen.next(null);
        }
    }

    showConfigSidebar() {
        this.state.configSidebarVisible = true;
    }

    isOverlay() {
        return this.config.menuMode === 'overlay';
    }

    isDesktop() {
        return window.innerWidth > 991;
    }

    isMobile() {
        return !this.isDesktop();
    }

    onConfigUpdate() {
        this.configUpdate.next(this.config);
    }

}
