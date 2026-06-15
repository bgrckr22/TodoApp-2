import { Component, OnInit } from '@angular/core';
import { MessageService } from 'primeng/api';
import { forkJoin, Observable } from 'rxjs';
import { AdminService } from '../../service/admin.service';
import { AdminUser } from '../../model/admin-models';

@Component({
  selector: 'app-admin-users-table',
  templateUrl: './admin-users-table.component.html',
  styleUrls: ['./admin-users-table.component.scss'],
})
export class AdminUsersTableComponent implements OnInit {

  data: AdminUser[] = [];
  totalCount = 0;
  loading = true;
  page = 1;
  pageSize = 10;

  search = '';
  roleFilter: string | null = null;
  activeFilter: boolean | null = null;

  roleOptions = [
    { label: 'Tüm Roller', value: null },
    { label: 'Admin', value: 'Admin' },
    { label: 'User', value: 'User' },
  ];

  activeOptions = [
    { label: 'Tümü', value: null },
    { label: 'Aktif', value: true },
    { label: 'Pasif', value: false },
  ];

  editRoleOptions = [
    { label: 'Admin', value: 'Admin' },
    { label: 'User', value: 'User' },
  ];

  display = false;
  editing: AdminUser | null = null;
  editRole = 'User';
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
    this.adminService.getUsers(
      this.search || undefined,
      this.roleFilter ?? undefined,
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
        this.messageService.add({ severity: 'error', summary: 'Hata', detail: 'Kullanıcılar yüklenemedi' });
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

  openEdit(user: AdminUser): void {
    this.editing = user;
    this.editRole = user.roles?.includes('Admin') ? 'Admin' : 'User';
    this.editIsActive = user.isActive;
    this.display = true;
  }

  save(): void {
    if (!this.editing) return;
    const user = this.editing;
    const currentRole = user.roles?.includes('Admin') ? 'Admin' : 'User';

    const requests: Observable<any>[] = [];
    if (this.editRole !== currentRole) requests.push(this.adminService.updateUserRole(user.id, this.editRole));
    if (this.editIsActive !== user.isActive) requests.push(this.adminService.updateUserStatus(user.id, this.editIsActive));

    if (requests.length === 0) {
      this.display = false;
      return;
    }

    forkJoin(requests).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Başarılı', detail: 'Kullanıcı güncellendi' });
        this.display = false;
        this.load();
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Hata', detail: 'Güncelleme başarısız' });
      },
    });
  }
}
