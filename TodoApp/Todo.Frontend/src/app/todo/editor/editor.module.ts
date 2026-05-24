import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { DocumentModalComponent } from './compoents/document-modal.component';
import { ProjectModalComponent } from './compoents/project-modal.component';


@NgModule({
  declarations: [
    DocumentModalComponent,
    ProjectModalComponent,

  ],
  imports: [
    CommonModule,
    FormsModule,
    InputTextModule,
    ButtonModule,
    ToastModule,
    TableModule
  ],
  exports: [
    DocumentModalComponent,
    ProjectModalComponent
  ]
})
export class EditorModule { }