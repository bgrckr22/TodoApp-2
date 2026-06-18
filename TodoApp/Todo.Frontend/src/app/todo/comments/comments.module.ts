import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommentPanelComponent } from './components/comment-panel.component';
import { CommentThreadComponent } from './components/comment-thread.component';

@NgModule({
  declarations: [CommentPanelComponent, CommentThreadComponent],
  imports: [CommonModule, FormsModule],
  exports: [CommentPanelComponent],
})
export class CommentsModule {}
