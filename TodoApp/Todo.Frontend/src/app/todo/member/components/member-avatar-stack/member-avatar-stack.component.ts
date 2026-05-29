import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { Subscription } from 'rxjs';
import { ProjectMemberService } from '../../service/project-member.service';
import { ProjectMember, InvitationStatus } from '../../model/project-member.model';

@Component({
  selector: 'app-member-avatar-stack',
  templateUrl: './member-avatar-stack.component.html',
  styleUrls: ['./member-avatar-stack.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberAvatarStackComponent implements OnInit, OnDestroy {

  @Output() openModal = new EventEmitter<void>();

  visibleMembers: ProjectMember[] = [];
  extraCount = 0;

  private subs = new Subscription();

  constructor(
    private memberService: ProjectMemberService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.subs.add(this.memberService.members$.subscribe(members => {
      const accepted = members.filter(m => m.status === InvitationStatus.Accepted);
      this.visibleMembers = accepted.slice(0, 3);
      this.extraCount     = Math.max(0, accepted.length - 3);
      this.cdr.markForCheck();
    }));
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  initials(name: string): string {
    return name.split(' ').map(w => w[0] ?? '').join('').toUpperCase().slice(0, 2);
  }

  color(userId: string): string {
    const colors = ['#6366f1','#ec4899','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ef4444'];
    let h = 0;
    for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) & 0xffffffff;
    return colors[Math.abs(h) % colors.length];
  }
}
