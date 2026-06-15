import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { LayoutService } from '../service/app.layout.service';
import { ProjectService } from '../../board/service/project.service';
import { BoardService } from '../../board/service/board.service';
import { DecodeService } from '../../service/decode.service';

@Component({
    selector: 'app-menu',
    templateUrl: './app.menu.component.html',
    styleUrls: ['./app.menu.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppMenuComponent implements OnInit, OnDestroy {

    private subs = new Subscription();

    projects: any[] = [];

    loading = true;

    openedMenuId: string | null = null;
    openedBoardMenuId: string | null = null;

    menuAnchor: { top: number; left: number } | null = null;
    boardMenuAnchor: { top: number; left: number } | null = null;

    activeBoard: any = null;
    activeBoardProjectId: string | null = null;

    expandedProjects = new Set<string>();

    activeBoardId: string | null = null;

    isAdmin = false;

    @HostListener('document:click')
    closeMenu() {
        this.openedMenuId = null;
        this.openedBoardMenuId = null;
        this.menuAnchor = null;
        this.boardMenuAnchor = null;
        this.activeBoard = null;
        this.activeBoardProjectId = null;
    }
    constructor(
        public layoutService: LayoutService,
        private projectService: ProjectService,
        private boardService: BoardService,
        private router: Router,
        private cdr: ChangeDetectorRef,
        private decodeService: DecodeService,
    ) { }

    ngOnInit(): void {
        this.isAdmin = this.decodeService.isAdmin();

        this.subs.add(this.projectService.loadProjects().subscribe(() => {
            this.loading = false;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.projectService.projects$.subscribe(res => {
            this.projects = res;
            if (res.length && this.expandedProjects.size === 0) {
                this.expandedProjects.add(res[0].id);
            }
            this.cdr.markForCheck();
        }));

        this.subs.add(this.projectService.activeBoard$.subscribe(res => {
            this.activeBoardId = res?.boardId ?? null;
            this.cdr.markForCheck();
        }));
    }

    trackProject(_i: number, p: any) { return p.id; }
    trackBoard(_i: number, b: any) { return b.id; }

    ngOnDestroy(): void { this.subs.unsubscribe(); }

    // ======================
    // ACCORDION
    // ======================

    toggleProject(projectId: string) {

        if (this.expandedProjects.has(projectId)) {
            this.expandedProjects.delete(projectId);
            return;
        }

        this.expandedProjects.add(projectId);
    }

    isExpanded(projectId: string): boolean {
        return this.expandedProjects.has(projectId);
    }

    // ======================
    // CREATE
    // ======================

    createProject() {
        this.layoutService.openCreateProjectModal();
    }

    createBoard(projectId: string) {
        this.layoutService.openCreateBoardModal(projectId);
    }

    // ======================
    // BOARD
    // ======================

    openBoard(board: any) {

        this.projectService.selectBoard(
            board.id,
            board.name
        );

        this.router.navigate(['/board']);
    }

    // ======================
    // MENU
    // ======================

    toggleProjectMenu(projectId: string, event: MouseEvent) {

        event.stopPropagation();

        if (this.openedMenuId === projectId) {
            this.openedMenuId = null;
            this.menuAnchor = null;
            return;
        }

        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        this.menuAnchor = { top: rect.bottom + 4, left: rect.left };
        this.openedMenuId = projectId;
    }

    editProject(project: any) {

        this.layoutService.openEditProjectModal(project);

        this.openedMenuId = null;
    }

    deleteProject(projectId: string) {

        this.projectService
            .delete(projectId)
            .subscribe(() => {

                this.projectService
                    .loadProjects()
                    .subscribe();
            });

        this.openedMenuId = null;
    }

    // ======================
    // BOARD MENU
    // ======================

    toggleBoardMenu(board: any, projectId: string, event: MouseEvent) {
        event.stopPropagation();
        if (this.openedBoardMenuId === board.id) {
            this.openedBoardMenuId = null;
            this.boardMenuAnchor = null;
            this.activeBoard = null;
            this.activeBoardProjectId = null;
        } else {
            const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
            this.boardMenuAnchor = { top: rect.bottom + 4, left: rect.right - 190 };
            this.openedBoardMenuId = board.id;
            this.activeBoard = board;
            this.activeBoardProjectId = projectId;
        }
        this.openedMenuId = null;
        this.menuAnchor = null;
    }

    editBoard() {
        if (!this.activeBoard || !this.activeBoardProjectId) return;
        this.layoutService.openEditBoardModal(this.activeBoard, this.activeBoardProjectId);
        this.openedBoardMenuId = null;
        this.boardMenuAnchor = null;
    }

    deleteBoard() {
        if (!this.activeBoard) return;
        const boardId = this.activeBoard.id;
        this.boardService.deleteBoard(boardId).subscribe(() => {
            this.projectService.loadProjects().subscribe();
            if (this.activeBoardId === boardId) this.router.navigate(['/home']);
        });
        this.openedBoardMenuId = null;
        this.boardMenuAnchor = null;
        this.activeBoard = null;
    }
}