import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component,
  EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output,
} from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ProjectMemberService } from '../../service/project-member.service';
import { InvitationStatus, MyInvitation, ProjectMember, ProjectRole, ROLE_LABELS } from '../../model/project-member.model';
import { DecodeService } from '../../../service/decode.service';
import { ProjectService } from '../../../board/service/project.service';

@Component({
  selector: 'app-member-management-modal',
  templateUrl: './member-management-modal.component.html',
  styleUrls: ['./member-management-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberManagementModalComponent implements OnInit, OnChanges, OnDestroy {

  @Input() projectId!: string;
  @Input() initialTab: 'members' | 'sent' | 'invitations' = 'members';
  @Input() isViewerMode = false;
  @Output() close = new EventEmitter<void>();

  get hasProject(): boolean { return !!this.projectId; }

  members: ProjectMember[]   = [];
  invitations: MyInvitation[] = [];

  inviteQuery = '';   // email or username
  inviteRole: ProjectRole = ProjectRole.Viewer;
  inviteError = '';
  inviteLoading = false;

  activeTab: 'members' | 'sent' | 'invitations' = 'members';   // overridden by initialTab in ngOnInit

  readonly ProjectRole         = ProjectRole;
  readonly InvitationStatus    = InvitationStatus;
  readonly ROLE_LABELS         = ROLE_LABELS;
  readonly roleOptions         = [
    { label: 'Viewer', value: ProjectRole.Viewer },
    { label: 'Editor', value: ProjectRole.Editor },
  ];

  currentUserId: string | null = null;

  private subs = new Subscription();

  constructor(
    private memberService: ProjectMemberService,
    private projectService: ProjectService,
    private decodeService: DecodeService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  navigateToProfile(userName: string, event: MouseEvent): void {
    event.stopPropagation();
    if (!userName) return;
    this.close.emit();
    this.router.navigate(['/u', userName]);
  }

  ngOnInit(): void {
    this.currentUserId = this.decodeService.getUserId();
    this.activeTab     = this.initialTab;

    this.subs.add(this.memberService.members$.subscribe(m => {
      this.members = m;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.memberService.invitations$.subscribe(inv => {
      this.invitations = inv;
      this.cdr.markForCheck();
    }));
  }

  ngOnChanges(): void {
    if (this.projectId) {
      this.memberService.loadMembers(this.projectId).subscribe();
      this.memberService.loadMyInvitations().subscribe();
    }
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  get acceptedMembers(): ProjectMember[] {
    return this.members.filter(m => m.status === InvitationStatus.Accepted);
  }

  /** Current user can leave on their own — anyone but the owner ("sadece kendini"). */
  get canLeaveProject(): boolean {
    if (!this.currentUserId) return false;
    const me = this.acceptedMembers.find(m => m.userId === this.currentUserId);
    return !!me && me.role !== ProjectRole.Owner;
  }

  leaveProject(): void {
    if (!this.currentUserId || !this.canLeaveProject) return;
    this.memberService.remove(this.projectId, this.currentUserId).subscribe(() => {
      this.projectService.loadProjects().subscribe();
      this.close.emit();
    });
  }

  get pendingMembers(): ProjectMember[] {
    return this.members.filter(m => m.status === InvitationStatus.Pending);
  }

  sendInvite(): void {
    if (!this.inviteQuery.trim()) return;
    this.inviteLoading = true;
    this.inviteError   = '';
    this.memberService.invite(this.projectId, this.inviteQuery.trim(), this.inviteRole).subscribe({
      next: (res: any) => {
        this.inviteLoading = false;
        if (!res.isSuccessful) {
          this.inviteError = res.errorMessages?.[0] ?? 'Invite failed.';
        } else {
          this.inviteQuery = '';
          this.inviteError = '';
          // Reload members so the pending invite appears in the Sent tab immediately
          this.memberService.loadMembers(this.projectId).subscribe();
        }
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.inviteLoading = false;
        this.inviteError = err?.error?.errorMessages?.[0] ?? err?.error?.message ?? 'Failed to send invite.';
        this.cdr.markForCheck();
      },
    });
  }

  removeMember(m: ProjectMember): void {
    this.memberService.remove(this.projectId, m.userId).subscribe();
  }

  changeRole(m: ProjectMember, role: ProjectRole): void {
    this.memberService.updateRole(m.membershipId, role).subscribe();
  }

  acceptInvitation(inv: MyInvitation): void {
    this.memberService.accept(inv.membershipId).subscribe({
      next: () => {
        // Reload invitations list and also add the project to sidebar
        this.memberService.loadMyInvitations().subscribe();
        this.projectService.loadProjects().subscribe();
      },
    });
  }

  declineInvitation(inv: MyInvitation): void {
    this.memberService.decline(inv.membershipId).subscribe();
  }

  initials(name: string): string {
    return name.split(' ').map(w => w[0] ?? '').join('').toUpperCase().slice(0, 2);
  }

  avatarColor(userId: string): string {
    const colors = ['#6366f1','#ec4899','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ef4444'];
    let h = 0;
    for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) & 0xffffffff;
    return colors[Math.abs(h) % colors.length];
  }
}
