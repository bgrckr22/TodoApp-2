import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { LayoutService } from './service/app.layout.service';
import { AuthService } from '../service/auth.service';
import { ThemeService } from '../service/theme.service';
import { ProjectMemberService } from '../member/service/project-member.service';
import { ProjectService } from '../board/service/project.service';
import { DecodeService } from '../service/decode.service';
import { InvitationStatus, ProjectRole } from '../member/model/project-member.model';

@Component({
    selector: 'app-topbar',
    templateUrl: './app.topbar.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppTopBarComponent implements OnInit, OnDestroy {

    @Output() openMembers = new EventEmitter<'members' | 'sent' | 'invitations'>();
    @Input() isDashboard = false;

    @ViewChild('menubutton') menuButton!: ElementRef;
    @ViewChild('topbarmenubutton') topbarMenuButton!: ElementRef;
    @ViewChild('topbarmenu') menu!: ElementRef;

    pendingInviteCount  = 0;
    activeBoardProjectId: string | null = null;
    profileMenuOpen = false;

    private subs = new Subscription();

    constructor(
        public layoutService: LayoutService,
        private authService: AuthService,
        public themeService: ThemeService,
        public memberService: ProjectMemberService,
        private projectService: ProjectService,
        private decodeService: DecodeService,
        private router: Router,
        private cdr: ChangeDetectorRef,
    ) {}

    ngOnInit(): void {
        this.subs.add(this.memberService.invitations$.subscribe(inv => {
            this.pendingInviteCount = inv.length;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.projectService.activeBoard$.subscribe(active => {
            // Clear stale members from previous board/user before loading fresh data
            this.memberService.clearMembers();

            if (!active?.boardId) { this.activeBoardProjectId = null; this.cdr.markForCheck(); return; }

            let project = this.projectService.projects.find(p =>
                (p.boards ?? []).some(b => b.id === active.boardId));

            // Not one of "my" projects — could be a public project opened from Discover/feed
            // (the viewer is just a guest). Fall back to the project handed over by the feed
            // so the topbar still shows correct info instead of stale data from the last board.
            const guest = !project;
            if (guest) {
                const ext = this.projectService.externalProject;
                if (ext && (ext.boards ?? []).some(b => b.id === active.boardId)) project = ext;
            } else {
                this.projectService.setExternalProject(null);
            }

            this.activeBoardProjectId = project?.id ?? null;

            if (project) {
                const myId = this.decodeService.getUserId();

                if (project.ownerId === myId) {
                    // Owner: not in members list
                    this.memberService.setMyRole('owner');
                    this.memberService.loadMembers(project.id).subscribe();
                } else if (guest) {
                    // Public project we don't belong to — backend grants read-only Viewer access.
                    this.memberService.setMyRole(ProjectRole.Viewer);
                } else {
                    this.memberService.loadMembers(project.id).subscribe({
                        next: () => {
                            const me = this.memberService.members.find(
                                m => m.userId === myId && m.status === InvitationStatus.Accepted);
                            this.memberService.setMyRole(me?.role ?? null);
                        },
                    });
                }
            }
            this.cdr.markForCheck();
        }));

        this.memberService.loadMyInvitations().subscribe();
    }

    ngOnDestroy(): void { this.subs.unsubscribe(); }

    openMemberModal(tab: 'members' | 'sent' | 'invitations' = 'members'): void {
        this.openMembers.emit(tab as any);
        this.profileMenuOpen = false;
        this.cdr.markForCheck();
    }

    toggleProfileMenu(e: MouseEvent): void {
        e.stopPropagation();
        this.profileMenuOpen = !this.profileMenuOpen;
        this.cdr.markForCheck();
    }

    @HostListener('document:click')
    onDocumentClick(): void {
        if (this.profileMenuOpen) { this.profileMenuOpen = false; this.cdr.markForCheck(); }
    }

    goToProfile(): void {
        const username = this.decodeService.getUserName();
        if (!username) return;
        this.profileMenuOpen = false;
        this.cdr.markForCheck();
        this.router.navigate(['/u', username]);
    }

    logout(): void {
        this.memberService.resetAll();
        this.projectService.reset();
        this.profileMenuOpen = false;
        this.authService.logout();
    }
}
