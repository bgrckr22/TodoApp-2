import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommentNode } from '../model/comment.model';

@Component({
  selector: 'app-comment-thread',
  templateUrl: './comment-thread.component.html',
  styleUrls: ['./comment-thread.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentThreadComponent {
  @Input() node!: CommentNode;
  @Input() currentUserId: string | null = null;
  @Input() canModerate = false;
  @Input() maxIndent = 4;

  @Output() reply  = new EventEmitter<{ parentId: string; content: string }>();
  @Output() edit   = new EventEmitter<{ id: string; content: string }>();
  @Output() remove = new EventEmitter<string>();

  replying = false;
  editing = false;
  collapsed = false;
  replyText = '';
  editText = '';

  get isOwn(): boolean { return !!this.currentUserId && this.node.authorId === this.currentUserId; }
  get canDelete(): boolean { return this.isOwn || this.canModerate; }

  startReply(): void { this.replying = true; this.editing = false; this.replyText = ''; }
  startEdit(): void { this.editing = true; this.replying = false; this.editText = this.node.content; }
  cancel(): void { this.replying = false; this.editing = false; }

  submitReply(): void {
    const t = this.replyText.trim();
    if (!t) return;
    this.reply.emit({ parentId: this.node.id, content: t });
    this.replyText = '';
    this.replying = false;
  }

  submitEdit(): void {
    const t = this.editText.trim();
    if (!t || t === this.node.content) { this.editing = false; return; }
    this.edit.emit({ id: this.node.id, content: t });
    this.editing = false;
  }

  confirmDelete(): void {
    if (confirm('Bu yorumu silmek istediğine emin misin?')) this.remove.emit(this.node.id);
  }

  initial(): string {
    return (this.node.authorName || '?').trim().charAt(0).toUpperCase() || '?';
  }

  timeAgo(): string {
    const then = new Date(this.node.createdDate).getTime();
    if (isNaN(then)) return '';
    const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
    if (s < 60) return 'az önce';
    if (s < 3600) return `${Math.floor(s / 60)}d`;
    if (s < 86400) return `${Math.floor(s / 3600)}s`;
    if (s < 86400 * 30) return `${Math.floor(s / 86400)}g`;
    if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}ay`;
    return `${Math.floor(s / (86400 * 365))}y`;
  }

  trackChild(_i: number, c: CommentNode): string { return c.id; }
}
