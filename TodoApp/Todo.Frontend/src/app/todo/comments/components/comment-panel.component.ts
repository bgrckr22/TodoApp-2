import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter,
  Input, OnChanges, OnDestroy, Output, SimpleChanges,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { CommentService } from '../service/comment.service';
import { CommentNode, CommentSort, ProjectComment } from '../model/comment.model';
import { DecodeService } from '../../service/decode.service';

@Component({
  selector: 'app-comment-panel',
  templateUrl: './comment-panel.component.html',
  styleUrls: ['./comment-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentPanelComponent implements OnChanges, OnDestroy {
  @Input() projectId!: string;
  @Input() variant: 'embedded' | 'overlay' = 'embedded';
  /** Project owner id — when it matches the viewer, they may moderate any comment. */
  @Input() ownerId: string | null = null;
  @Output() close = new EventEmitter<void>();

  /** Owner may delete anyone's comment (the backend enforces this too). */
  get canModerate(): boolean { return !!this.ownerId && this.ownerId === this.currentUserId; }

  tree: CommentNode[] = [];
  count = 0;
  loading = false;
  sort: CommentSort = 'newest';
  newComment = '';
  currentUserId: string | null = null;

  private flat: ProjectComment[] = [];
  private subs = new Subscription();

  constructor(
    public svc: CommentService,
    private decode: DecodeService,
    private cdr: ChangeDetectorRef,
  ) {
    this.currentUserId = this.decode.getUserId();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] && this.projectId) {
      this.subs.unsubscribe();
      this.subs = new Subscription();
      this.svc.openProject(this.projectId);

      this.subs.add(this.svc.comments$.subscribe(list => {
        this.flat = list;
        this.rebuild();
        this.cdr.markForCheck();
      }));
      this.subs.add(this.svc.count$.subscribe(c => { this.count = c; this.cdr.markForCheck(); }));
      this.subs.add(this.svc.loading$.subscribe(l => { this.loading = l; this.cdr.markForCheck(); }));
    }
  }

  private rebuild(): void {
    this.tree = this.buildTree(this.flat);
  }

  private buildTree(list: ProjectComment[]): CommentNode[] {
    const map = new Map<string, CommentNode>();
    list.forEach(c => map.set(c.id, { ...c, children: [], depth: 0 }));

    const roots: CommentNode[] = [];
    map.forEach(node => {
      const parent = node.parentCommentId ? map.get(node.parentCommentId) : null;
      if (parent) parent.children.push(node);
      else roots.push(node);
    });

    const setDepth = (n: CommentNode, d: number) => { n.depth = d; n.children.forEach(c => setDepth(c, d + 1)); };
    roots.forEach(r => setDepth(r, 0));

    const byOldest = (a: CommentNode, b: CommentNode) => +new Date(a.createdDate) - +new Date(b.createdDate);
    const sortChildren = (n: CommentNode) => { n.children.sort(byOldest); n.children.forEach(sortChildren); };
    roots.forEach(sortChildren);

    roots.sort((a, b) => {
      if (this.sort === 'oldest') return byOldest(a, b);
      if (this.sort === 'mostReplies') return b.children.length - a.children.length;
      return +new Date(b.createdDate) - +new Date(a.createdDate);
    });

    return roots;
  }

  setSort(s: CommentSort): void { this.sort = s; this.rebuild(); }

  submitNew(): void {
    const t = this.newComment.trim();
    if (!t) return;
    this.svc.create(this.projectId, t).subscribe();
    this.newComment = '';
  }

  onReply(e: { parentId: string; content: string }): void {
    this.svc.create(this.projectId, e.content, e.parentId).subscribe();
  }
  onEdit(e: { id: string; content: string }): void { this.svc.edit(e.id, e.content).subscribe(); }
  onRemove(id: string): void { this.svc.remove(id).subscribe(); }

  trackRoot(_i: number, n: CommentNode): string { return n.id; }

  ngOnDestroy(): void { this.subs.unsubscribe(); }
}
