import { ChangeDetectionStrategy, Component, Input, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { BoardService } from '../../board/service/board.service';
import { ProjectService } from '../../board/service/project.service';
import { LayoutService } from '../../layout/service/app.layout.service';

@Component({
  selector: 'app-project-modal',
  templateUrl: './project-modal.component.html',
  styleUrls: ['./project-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectModalComponent implements OnInit {

  @Input() config: any;

  loading = false;

  form = {
    name: '',
    description: ''
  };

  constructor(
    public layoutService: LayoutService,
    private projectService: ProjectService,
    private boardService: BoardService,
    private router: Router
  ) { }

  ngOnInit(): void {

    if (this.config?.mode === 'edit' && this.config?.data) {

      this.form.name = this.config.data.name;
      this.form.description = this.config.data.description || '';
    }
  }

  get isBoardMode(): boolean {
    return this.config?.type === 'board';
  }

  get isEditMode(): boolean {
    return this.config?.mode === 'edit';
  }

  submit() {

    if (!this.form.name?.trim()) return;

    this.loading = true;

    // ======================
    // BOARD
    // ======================

    if (this.isBoardMode) {

      // UPDATE
      if (this.isEditMode) {

        this.boardService.updateBoard({
          id: this.config.boardId,
          name: this.form.name,
          description: this.form.description
        }).subscribe(() => {

          this.projectService.loadProjects().subscribe(() => {
            this.close();
          });
        });

        return;
      }

      // CREATE
      this.boardService.createBoard({
        projectId: this.config.projectId,
        name: this.form.name,
        description: this.form.description
      }).subscribe((res: any) => {

        this.projectService.loadProjects().subscribe(() => {

          const boardId = res.data;

          this.projectService.selectBoard(
            boardId,
            this.form.name
          );

          this.router.navigate(['/board']);

          this.close();
        });
      });

      return;
    }

    // ======================
    // PROJECT
    // ======================

    // UPDATE
    if (this.isEditMode) {

      this.projectService.update({
        id: this.config.projectId,
        name: this.form.name,
        description: this.form.description,
      }).subscribe(() => {

        this.projectService.loadProjects().subscribe(() => {
          this.close();
        });
      });

      return;
    }

    // CREATE
    this.projectService.create({
      name: this.form.name,
      description: this.form.description,
      coverImageUrl: null
    }).subscribe(() => {

      this.projectService.loadProjects().subscribe(() => {
        this.close();
      });
    });
  }

  close() {
    this.layoutService.closeProjectModal();
  }
}