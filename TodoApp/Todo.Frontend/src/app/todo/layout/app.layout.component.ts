import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, Renderer2, ViewChild } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { LayoutService } from "./service/app.layout.service";
import { AppSidebarComponent } from "./sidebar/app.sidebar.component";
import { AppTopBarComponent } from './app.topbar.component';
import { NodeType } from '../node/model/nodeType';
import { MenuItemService } from './service/app.menuitem.service';
import { SidebarService } from './service/app.sidebar.service';
import { SelectionService } from '../node/service/selection.service';
import { NodeService } from '../node/service/node.service';
import { EdgeSelectionService } from '../edge/services/edge-selection.service';
import { ProjectService } from '../board/service/project.service';
import { ProjectMemberService } from '../member/service/project-member.service';
import { ProjectRole } from '../member/model/project-member.model';
import { CollaborationService } from '../board/service/collaboration.service';

@Component({
    selector: 'app-layout',
    templateUrl: './app.layout.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppLayoutComponent implements OnDestroy {

    overlayMenuOpenSubscription: Subscription;
    private subs = new Subscription();

    menuOutsideClickListener: any;
    activeSidebar: string | null = null;
    selectedTool: NodeType | null = null;
    profileMenuOutsideClickListener: any;
    isNodeSelected: boolean = false;
    isEdgeSelected: boolean = false;
    isDashboard: boolean = true;
    currentEditorDoc: any = null;
    showMemberModal = false;
    memberModalTab: 'members' | 'sent' | 'invitations' = 'members';
    activeMemberProjectId: string | null = null;
    isViewerMode = false;

    @ViewChild(AppSidebarComponent) appSidebar!: AppSidebarComponent;
    @ViewChild(AppTopBarComponent) appTopbar!: AppTopBarComponent;
    @ViewChild('sidebarPanel') sidebarPanel!: ElementRef;

    constructor(
        public layoutService: LayoutService,
        private menuItemService: MenuItemService,
        private nodeService: NodeService,
        private sidebarService: SidebarService,
        private selectionService: SelectionService,
        private edgeSelectionService: EdgeSelectionService,
        private projectService: ProjectService,
        private memberService: ProjectMemberService,
        private collab: CollaborationService,
        public renderer: Renderer2,
        public router: Router,
        private cdr: ChangeDetectorRef,
    ) {
        this.overlayMenuOpenSubscription = this.layoutService.overlayOpen$.subscribe(() => {
            if (!this.menuOutsideClickListener) {
                this.menuOutsideClickListener = this.renderer.listen('document', 'click', event => {
                    const isOutsideClicked = !(this.appSidebar.el.nativeElement.isSameNode(event.target) || this.appSidebar.el.nativeElement.contains(event.target)
                        || this.appTopbar.menuButton.nativeElement.isSameNode(event.target) || this.appTopbar.menuButton.nativeElement.contains(event.target));
                    if (isOutsideClicked) { this.hideMenu(); }
                });
            }
            if (!this.profileMenuOutsideClickListener) {
                this.profileMenuOutsideClickListener = this.renderer.listen('document', 'click', event => {
                    const isOutsideClicked = !(this.appTopbar.menu.nativeElement.isSameNode(event.target) || this.appTopbar.menu.nativeElement.contains(event.target)
                        || this.appTopbar.topbarMenuButton.nativeElement.isSameNode(event.target) || this.appTopbar.topbarMenuButton.nativeElement.contains(event.target));
                    if (isOutsideClicked) { this.hideProfileMenu(); }
                });
            }
            if (this.layoutService.state.staticMenuMobileActive) { this.blockBodyScroll(); }
        });

        this.subs.add(this.router.events.pipe(filter(event => event instanceof NavigationEnd))
            .subscribe((event: any) => {
                this.hideMenu();
                this.hideProfileMenu();
                this.isDashboard = this._isHome(event.urlAfterRedirects);
                this.cdr.markForCheck();
            }));
        this.isDashboard = this._isHome(this.router.url);

        this.subs.add(this.selectionService.selectedNode$.subscribe(node => {
            this.isNodeSelected = !!node;
            // Auto-close only — opening requires user to click the gear button
            if (!node && this.activeSidebar === 'nodes') { this.sidebarService.close(); }
            this.cdr.markForCheck();
        }));

        this.subs.add(this.sidebarService.sidebar$.subscribe((s: any) => {
            this.activeSidebar = s;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.edgeSelectionService.selectedEdge$.subscribe(edge => {
            this.isEdgeSelected = !!edge;
            // Auto-close only — opening requires user to click the gear button
            if (!edge && this.activeSidebar === 'edges') { this.sidebarService.close(); }
            this.cdr.markForCheck();
        }));

        this.subs.add(this.layoutService.editorDoc$.subscribe(doc => {
            this.currentEditorDoc = doc;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.projectService.activeBoard$.subscribe(active => {
            if (!active?.boardId) { this.activeMemberProjectId = null; return; }
            const proj = this.projectService.projects.find(p =>
                (p.boards ?? []).some(b => b.id === active.boardId));
            this.activeMemberProjectId = proj?.id ?? null;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.memberService.myRole$.subscribe(role => {
            this.isViewerMode = role === ProjectRole.Viewer;
            this.cdr.markForCheck();
        }));
    }

    openMembersModal(tab: 'members' | 'sent' | 'invitations' = 'members'): void {
        this.memberModalTab = tab;
        this.showMemberModal = true;
        this.cdr.markForCheck();
    }

    closeMembersModal(): void {
        this.showMemberModal = false;
        this.cdr.markForCheck();
    }


    @HostListener('document:mousedown', ['$event'])
    onDocumentClick(event: MouseEvent) {

        if (!this.activeSidebar) return;

        const sidebarEl = this.sidebarPanel?.nativeElement;

        if (!sidebarEl) return;

        const target = event.target as HTMLElement;

        if (sidebarEl.contains(target)) return;

        if (target.closest('.sidebar-mini')) return;

        this.activeSidebar = null;
    }

    startEdgeDrag() {
        this.menuItemService.startEdgeDrag();
    }

    select(type: NodeType) {
        this.menuItemService.setTool(type);
    }
    broadcastTitle(title: string) {
        const doc = this.layoutService.editorDoc;
        if (doc?.id) this.collab.sendNodeUpdated(doc.id, title, undefined, undefined);
    }

    handleEditorClose(updatedDoc: any) {
        this.nodeService.updateContent({
            id: updatedDoc.id,
            title: updatedDoc.title,
            content: updatedDoc.content,
        }).subscribe(() => {
            this.nodeService.notifyUpdate(updatedDoc);
        });
        // Broadcast title to remote users on close
        this.collab.sendNodeUpdated(updatedDoc.id, updatedDoc.title, undefined, undefined);
        this.layoutService.closeEditor();
    }

    toggleSidebar(type: string) {
        if (this.activeSidebar === type) {
            this.sidebarService.close();
        } else {
            this.sidebarService.open(type);
        }
    }
    hideMenu() {
        this.layoutService.state.overlayMenuActive = false;
        this.layoutService.state.staticMenuMobileActive = false;
        this.layoutService.state.menuHoverActive = false;
        if (this.menuOutsideClickListener) {
            this.menuOutsideClickListener();
            this.menuOutsideClickListener = null;
        }
        this.unblockBodyScroll();
    }

    hideProfileMenu() {
        this.layoutService.state.profileSidebarVisible = false;
        if (this.profileMenuOutsideClickListener) {
            this.profileMenuOutsideClickListener();
            this.profileMenuOutsideClickListener = null;
        }
    }

    blockBodyScroll(): void {
        if (document.body.classList) {
            document.body.classList.add('blocked-scroll');
        }
        else {
            document.body.className += ' blocked-scroll';
        }
    }

    unblockBodyScroll(): void {
        if (document.body.classList) {
            document.body.classList.remove('blocked-scroll');
        }
        else {
            document.body.className = document.body.className.replace(new RegExp('(^|\\b)' +
                'blocked-scroll'.split(' ').join('|') + '(\\b|$)', 'gi'), ' ');
        }
    }

    get containerClass() {
        return {
            'layout-theme-light': this.layoutService.config.colorScheme === 'light',
            'layout-theme-dark': this.layoutService.config.colorScheme === 'dark',
            'layout-overlay': this.layoutService.config.menuMode === 'overlay',
            'layout-static': this.layoutService.config.menuMode === 'static',
            'layout-static-inactive': this.layoutService.state.staticMenuDesktopInactive && this.layoutService.config.menuMode === 'static',
            'layout-overlay-active': this.layoutService.state.overlayMenuActive,
            'layout-mobile-active': this.layoutService.state.staticMenuMobileActive,
            'p-input-filled': this.layoutService.config.inputStyle === 'filled',
            'p-ripple-disabled': !this.layoutService.config.ripple
        }
    }

    private _isHome(url: string): boolean {
        return !url || url === '/' || url === '' || (!url.startsWith('/board') && !url.startsWith('/todo'));
    }

    ngOnDestroy() {
        this.overlayMenuOpenSubscription?.unsubscribe();
        this.subs.unsubscribe();
        this.menuOutsideClickListener?.();
        this.profileMenuOutsideClickListener?.();
    }
}
