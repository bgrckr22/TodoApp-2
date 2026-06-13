import { ChangeDetectionStrategy, Component, Input, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { BoardService } from '../../board/service/board.service';
import { ProjectService, ProjectVisibility } from '../../board/service/project.service';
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
  confirmingDelete = false;
  deleting = false;

  readonly ProjectVisibility = ProjectVisibility;

  form = {
    name: '',
    description: '',
    visibility: ProjectVisibility.Private,
  };

  tagChips: string[] = [];
  tagInput = '';

  private originalVisibility = ProjectVisibility.Private;

  constructor(
    public layoutService: LayoutService,
    private projectService: ProjectService,
    private boardService: BoardService,
    private router: Router
  ) { }

  ngOnInit(): void {

    if ((this.config?.mode === 'edit' || this.config?.mode === 'settings') && this.config?.data) {

      this.form.name = this.config.data.name;
      this.form.description = this.config.data.description || '';
      this.form.visibility = this.config.data.visibility ?? ProjectVisibility.Private;
      this.tagChips = [...(this.config.data.tags || [])];
      this.originalVisibility = this.form.visibility;
    }
  }

  get isBoardMode(): boolean {
    return this.config?.type === 'board';
  }

  get isEditMode(): boolean {
    return this.config?.mode === 'edit';
  }

  get isSettingsMode(): boolean {
    return this.config?.mode === 'settings';
  }

  get tagsValue(): string {
    return this.tagChips.join(', ');
  }

  onTagInputKeydown(event: KeyboardEvent): void {
    if (event.key === ',' || event.key === 'Enter') {
      event.preventDefault();
      this.commitTagInput();
    } else if (event.key === 'Backspace' && !this.tagInput && this.tagChips.length) {
      this.tagChips.pop();
    }
  }

  onTagInputBlur(): void {
    this.commitTagInput();
  }

  removeTag(index: number): void {
    this.tagChips.splice(index, 1);
  }

  private commitTagInput(): void {
    const tag = this.tagInput.trim().replace(/^#+/, '');
    this.tagInput = '';

    if (!tag || this.tagChips.includes(tag)) return;

    this.tagChips.push(tag);
  }

  setVisibility(visibility: ProjectVisibility): void {
    this.form.visibility = visibility;
  }

  toggleDeleteConfirm(): void {
    this.confirmingDelete = !this.confirmingDelete;
  }

  deleteProject(): void {
    if (!this.config?.projectId || this.deleting) return;

    this.deleting = true;

    this.projectService.delete(this.config.projectId).subscribe(() => {
      this.projectService.loadProjects().subscribe(() => {
        this.close();
        this.router.navigate(['/home']);
      });
    });
  }

  submit() {

    if (this.isSettingsMode) {

      if (!this.form.name?.trim()) return;

      this.loading = true;

      this.projectService.update({
        id: this.config.projectId,
        name: this.form.name,
        description: this.form.description,
        tags: this.tagsValue,
      }).subscribe(() => {

        if (this.form.visibility !== this.originalVisibility) {
          this.projectService.updateVisibility(this.config.projectId, this.form.visibility).subscribe(() => {
            this.projectService.loadProjects().subscribe(() => this.close());
          });
          return;
        }

        this.projectService.loadProjects().subscribe(() => this.close());
      });

      return;
    }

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
        tags: this.tagsValue,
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
      coverImageUrl: null,
      visibility: this.form.visibility,
      tags: this.tagsValue,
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