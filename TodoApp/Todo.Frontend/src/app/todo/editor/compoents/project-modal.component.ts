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
  confirmingDelete = false;
  deleting = false;

  form = {
    name: '',
    description: '',
    isPublic: false,
  };

  tagChips: string[] = [];
  tagInput = '';

  private originalIsPublic = false;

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
      this.form.isPublic = !!this.config.data.isPublic;
      this.tagChips = [...(this.config.data.tags || [])];
      this.originalIsPublic = this.form.isPublic;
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

  toggleVisibility(): void {
    this.form.isPublic = !this.form.isPublic;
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

        if (this.form.isPublic !== this.originalIsPublic) {
          this.projectService.updateVisibility(this.config.projectId, this.form.isPublic).subscribe(() => {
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