import { Component, OnInit } from '@angular/core';
import { MessageService } from 'primeng/api';
import { AdminService } from '../../service/admin.service';
import { AdminProject, ProjectVisibility } from '../../model/admin-models';

@Component({
  selector: 'app-admin-projects-table',
  templateUrl: './admin-projects-table.component.html',
  styleUrls: ['./admin-projects-table.component.scss'],
})
export class AdminProjectsTableComponent implements OnInit {

  data: AdminProject[] = [];
  totalCount = 0;
  loading = true;
  page = 1;
  pageSize = 10;

  search = '';
  visibilityFilter: ProjectVisibility | null = null;
  activeFilter: boolean | null = null;

  visibilityOptions = [
    { label: 'Tüm Görünürlükler', value: null },
    { label: 'Herkese Açık', value: ProjectVisibility.Public },
    { label: 'Sadece Arkadaşlar', value: ProjectVisibility.FriendsOnly },
    { label: 'Özel', value: ProjectVisibility.Private },
  ];

  activeOptions = [
    { label: 'Tümü', value: null },
    { label: 'Aktif', value: true },
    { label: 'Pasif', value: false },
  ];

  editVisibilityOptions = [
    { label: 'Herkese Açık', value: ProjectVisibility.Public },
    { label: 'Sadece Arkadaşlar', value: ProjectVisibility.FriendsOnly },
    { label: 'Özel', value: ProjectVisibility.Private },
  ];

  display = false;
  editing: AdminProject | null = null;
  editName = '';
  editVisibility: ProjectVisibility = ProjectVisibility.Public;
  editIsActive = true;

  private searchTimeout: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private adminService: AdminService,
    private messageService: MessageService,
  ) { }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.adminService.getProjects(
      this.search || undefined,
      this.visibilityFilter ?? undefined,
      this.activeFilter ?? undefined,
      this.page,
      this.pageSize,
    ).subscribe({
      next: (res: any) => {
        const result = res?.data ?? res ?? { items: [], totalCount: 0 };
        this.data = result.items ?? [];
        this.totalCount = result.totalCount ?? 0;
        this.loading = false;
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Hata', detail: 'Projeler yüklenemedi' });
        this.loading = false;
      },
    });
  }

  onLazyLoad(event: any): void {
    this.pageSize = event.rows ?? this.pageSize;
    this.page = Math.floor((event.first ?? 0) / this.pageSize) + 1;
    this.load();
  }

  onFilterChange(): void {
    this.page = 1;
    this.load();
  }

  onSearchChange(): void {
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => this.onFilterChange(), 400);
  }

  visibilityLabel(visibility: ProjectVisibility): string {
    switch (visibility) {
      case ProjectVisibility.Public: return 'Herkese Açık';
      case ProjectVisibility.FriendsOnly: return 'Sadece Arkadaşlar';
      case ProjectVisibility.Private: return 'Özel';
      default: return '-';
    }
  }

  openEdit(project: AdminProject): void {
    this.editing = project;
    this.editName = project.name;
    this.editVisibility = project.visibility;
    this.editIsActive = project.isActive;
    this.display = true;
  }

  save(): void {
    if (!this.editing) return;
    this.adminService.updateProject(this.editing.id, this.editName, this.editVisibility, this.editIsActive).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Başarılı', detail: 'Proje güncellendi' });
        this.display = false;
        this.load();
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Hata', detail: 'Güncelleme başarısız' });
      },
    });
  }
}
