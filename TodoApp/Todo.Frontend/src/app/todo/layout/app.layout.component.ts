import { Component, ElementRef, HostListener, OnDestroy, OnInit, Renderer2, ViewChild } from '@angular/core';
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

@Component({
    selector: 'app-layout',
    templateUrl: './app.layout.component.html'
})
export class AppLayoutComponent implements OnDestroy {

    overlayMenuOpenSubscription: Subscription;

    menuOutsideClickListener: any;
    activeSidebar: string | null = null;
    selectedTool: NodeType | null = null;
    profileMenuOutsideClickListener: any;
    isNodeSelected: boolean = false;
    isEdgeSelected: boolean = false;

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
        public renderer: Renderer2,
        public router: Router,
    ) {
        this.overlayMenuOpenSubscription = this.layoutService.overlayOpen$.subscribe(() => {
            if (!this.menuOutsideClickListener) {
                this.menuOutsideClickListener = this.renderer.listen('document', 'click', event => {
                    const isOutsideClicked = !(this.appSidebar.el.nativeElement.isSameNode(event.target) || this.appSidebar.el.nativeElement.contains(event.target)
                        || this.appTopbar.menuButton.nativeElement.isSameNode(event.target) || this.appTopbar.menuButton.nativeElement.contains(event.target));

                    if (isOutsideClicked) {
                        this.hideMenu();
                    }
                });
            }

            if (!this.profileMenuOutsideClickListener) {
                this.profileMenuOutsideClickListener = this.renderer.listen('document', 'click', event => {
                    const isOutsideClicked = !(this.appTopbar.menu.nativeElement.isSameNode(event.target) || this.appTopbar.menu.nativeElement.contains(event.target)
                        || this.appTopbar.topbarMenuButton.nativeElement.isSameNode(event.target) || this.appTopbar.topbarMenuButton.nativeElement.contains(event.target));

                    if (isOutsideClicked) {
                        this.hideProfileMenu();
                    }
                });
            }

            if (this.layoutService.state.staticMenuMobileActive) {
                this.blockBodyScroll();
            }
        });

        this.router.events.pipe(filter(event => event instanceof NavigationEnd))
            .subscribe(() => {
                this.hideMenu();
                this.hideProfileMenu();
            });
        this.selectionService.selectedNode$.subscribe(node => {
            this.isNodeSelected = !!node;
            if (node) {
                this.sidebarService.open('nodes');
            } else {
                this.sidebarService.close();
            }
        });

        this.sidebarService.sidebar$.subscribe((s: any) => {
            this.activeSidebar = s;
        });

        this.edgeSelectionService.selectedEdge$.subscribe(edge => {
            this.isEdgeSelected = !!edge;
            if (edge) {
                this.sidebarService.open('edges');
            } else if (this.activeSidebar === 'edges') {
                this.sidebarService.close();
            }
        });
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
    handleEditorClose(updatedDoc: any) {

        this.nodeService.updateContent({
            id: updatedDoc.id,
            title: updatedDoc.title,
            content: updatedDoc.content
        }).subscribe(() => {
            this.nodeService.notifyUpdate(updatedDoc); // 🔥 KRİTİK
        });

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

    ngOnDestroy() {
        if (this.overlayMenuOpenSubscription) {
            this.overlayMenuOpenSubscription.unsubscribe();
        }

        if (this.menuOutsideClickListener) {
            this.menuOutsideClickListener();
        }
    }
}
