import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  AfterViewInit,
  ElementRef,
  NgZone,
  ViewChild,
  Input,
  Output,
  EventEmitter,
  OnDestroy,
  ViewEncapsulation,
} from '@angular/core';
import type { Editor as TipTapEditor } from '@tiptap/core';

@Component({
  selector: 'app-document-modal',
  templateUrl: './document-modal.component.html',
  styleUrls: ['./document-modal.component.scss'],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentModalComponent implements AfterViewInit, OnDestroy {

  @Input() doc!: any;
  @Input() isReadOnly = false;
  @Output() onClose = new EventEmitter<any>();
  @Output() onTitleChange = new EventEmitter<string>();

  private _titleTimer: any = null;

  @ViewChild('editorEl') editorEl!: ElementRef;

  editor: TipTapEditor | null = null;

  constructor(private cdr: ChangeDetectorRef, private ngZone: NgZone) {}

  async ngAfterViewInit() {
    // Dynamic imports keep TipTap out of the initial bundle (~200 KB gzipped saved)
    const [
      { Editor },
      { default: StarterKit },
      { default: Underline },
      { default: TextAlign },
    ] = await Promise.all([
      import('@tiptap/core'),
      import('@tiptap/starter-kit'),
      import('@tiptap/extension-underline'),
      import('@tiptap/extension-text-align'),
    ]);

    setTimeout(() => {
      this.editor = new Editor({
        element: this.editorEl.nativeElement,
        extensions: [
          StarterKit,
          Underline,
          TextAlign.configure({ types: ['heading', 'paragraph'] }),
        ],
        content: this.doc?.content || '',
        onUpdate: () => this.ngZone.run(() => { this.autoSave(); this.cdr.markForCheck(); }),
        onSelectionUpdate: () => this.ngZone.run(() => this.cdr.markForCheck()),
      });

      if (this.isReadOnly) {
        this.editor.setEditable(false);
      } else {
        this.editor.commands.focus('end');
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy() {
    this.editor?.destroy();
  }

  run(command: (e: TipTapEditor) => void) {
    if (!this.editor) return;
    command(this.editor);
  }

  bold()        { this.run(e => e.chain().focus().toggleBold().run()); }
  italic()      { this.run(e => e.chain().focus().toggleItalic().run()); }
  strike()      { this.run(e => e.chain().focus().toggleStrike().run()); }
  h1()          { this.run(e => e.chain().focus().toggleHeading({ level: 1 }).run()); }
  h2()          { this.run(e => e.chain().focus().toggleHeading({ level: 2 }).run()); }
  bullet()      { this.run(e => e.chain().focus().toggleBulletList().run()); }
  ordered()     { this.run(e => e.chain().focus().toggleOrderedList().run()); }
  alignLeft()   { this.run(e => e.chain().focus().setTextAlign('left').run()); }
  alignCenter() { this.run(e => e.chain().focus().setTextAlign('center').run()); }
  alignRight()  { this.run(e => e.chain().focus().setTextAlign('right').run()); }
  quote()       { this.run(e => e.chain().focus().toggleBlockquote().run()); }
  hr()          { this.run(e => e.chain().focus().setHorizontalRule().run()); }
  code()        { this.run(e => e.chain().focus().toggleCodeBlock().run()); }
  undo()        { this.run(e => e.chain().focus().undo().run()); }
  redo()        { this.run(e => e.chain().focus().redo().run()); }

  titleInput(value: string) {
    this.doc.title = value;
    this.doc._titleNode?.text(value);
    clearTimeout(this._titleTimer);
    this._titleTimer = setTimeout(() => this.onTitleChange.emit(value), 400);
  }

  autoSave() {
    if (!this.editor) return;
    this.doc.content = this.editor.getHTML();
  }

  close() {
    if (!this.editor) return;
    this.onClose.emit({ ...this.doc, content: this.editor.getHTML() });
  }
}
