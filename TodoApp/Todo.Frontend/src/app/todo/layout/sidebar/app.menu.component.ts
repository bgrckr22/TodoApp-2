import { Component, HostListener, OnInit } from '@angular/core'; import { Router } from '@angular/router';

import { LayoutService } from '../service/app.layout.service';
import { ProjectService } from '../../board/service/project.service';

@Component({
    selector: 'app-menu',
    templateUrl: './app.menu.component.html',
    styleUrls: ['./app.menu.component.scss']
})
export class AppMenuComponent implements OnInit {

    projects: any[] = [];

    loading = true;

    openedMenuId: string | null = null;

    expandedProjects = new Set<string>();

    activeBoardId: string | null = null;
    @HostListener('document:click')
    closeMenu() {

        this.openedMenuId = null;
    }
    constructor(
        public layoutService: LayoutService,
        private projectService: ProjectService,
        private router: Router
    ) { }

    ngOnInit(): void {

        this.projectService
            .loadProjects()
            .subscribe(() => {

                this.loading = false;
            });

        this.projectService.projects$
            .subscribe(res => {
                this.projects = res;
                if (res.length && this.expandedProjects.size === 0) {
                    this.expandedProjects.add(res[0].id);
                }
            });

        this.projectService.activeBoard$
            .subscribe(res => {

                this.activeBoardId = res?.boardId ?? null;
            });
    }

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
            return;
        }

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
}