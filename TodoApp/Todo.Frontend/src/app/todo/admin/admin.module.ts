import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { TableModule } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { TabViewModule } from 'primeng/tabview';
import { InputSwitchModule } from 'primeng/inputswitch';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';

import { AdminComponent } from './admin.component';
import { AdminUsersTableComponent } from './components/admin-users-table/admin-users-table.component';
import { AdminProjectsTableComponent } from './components/admin-projects-table/admin-projects-table.component';
import { AdminBoardsTableComponent } from './components/admin-boards-table/admin-boards-table.component';

@NgModule({
  declarations: [
    AdminComponent,
    AdminUsersTableComponent,
    AdminProjectsTableComponent,
    AdminBoardsTableComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule.forChild([{ path: '', component: AdminComponent }]),
    TableModule,
    DialogModule,
    DropdownModule,
    InputTextModule,
    ButtonModule,
    TabViewModule,
    InputSwitchModule,
    TagModule,
    ToastModule,
  ],
})
export class AdminModule { }
