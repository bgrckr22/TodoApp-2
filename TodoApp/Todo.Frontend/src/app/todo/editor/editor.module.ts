import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DocumentModalComponent } from './compoents/document-modal.component';
import { ProjectModalComponent } from './compoents/project-modal.component';

@NgModule({
  declarations: [
    DocumentModalComponent,
    ProjectModalComponent,
  ],
  imports: [CommonModule, FormsModule],
  exports: [DocumentModalComponent, ProjectModalComponent],
})
export class EditorModule { }