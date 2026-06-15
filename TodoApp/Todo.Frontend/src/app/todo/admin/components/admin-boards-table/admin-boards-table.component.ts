import { Component, OnInit } from '@angular/core';
import { MessageService } from 'primeng/api';
import { AdminService } from '../../service/admin.service';
import { AdminBoard } from '../../model/admin-models';

@Component({
  selector: 'app-admin-boards-table',
  templateUrl: './admin-boards-table.component.html',
  styleUrls: ['./admin-boards-table.component.scss'],
})
export class AdminBoardsTableComponent implements OnInit {

  data: AdminBoard[] = [];
  totalCount = 0;
  loading = true;
  page = 1;
  pageSize = 10;

  search = '';
  projectFilter: string | null = null;
  activeFilter: boolean | null = null;

  projectOptions: { label: string; value: string | null }[] = [
    { label: 'Tüm Projeler', value: null },
  ];

  activeOptions = [
    { label: 'Tümü', value: null },
    { label: 'Aktif', value: true },
    { label: 'Pasif', value: false },
  ];

  display = false;
  editing: AdminBoard | null = null;
  editName = '';
  editIsActive = true;

  private searchTimeout: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private adminService: AdminService,
    private messageService: MessageService,
  ) { }

  ngOnInit(): void {
    this.loadProjectOptions();
    this.load();
  }

  loadProjectOptions(): void {
    this.adminService.getProjects(undefined, undefined, undefined, 1, 200).subscribe({
      next: (res: any) => {
        const result = res?.data ?? res ?? { items: [] };
        const projects = result.items ?? [];
        this.projectOptions = [
          { label: 'Tüm Projeler', value: null },
          ...projects.map((p: any) => ({ label: p.name, value: p.id })),
        ];
      },
    });
  }

  load(): void {
    this.loading = true;
    this.adminService.getBoards(
      this.search || undefined,
      this.projectFilter ?? undefined,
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
        this.messageService.add({ severity: 'error', summary: 'Hata', detail: 'Panolar yüklenemedi' });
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

  openEdit(board: AdminBoard): void {
    this.editing = board;
    this.editName = board.name;
    this.editIsActive = board.isActive;
    this.display = true;
  }

  save(): void {
    if (!this.editing) return;
    this.adminService.updateBoard(this.editing.id, this.editName, this.editIsActive).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Başarılı', detail: 'Pano güncellendi' });
        this.display = false;
        this.load();
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Hata', detail: 'Güncelleme başarısız' });
      },
    });
  }
}
