import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { LayoutService } from './service/app.layout.service';
import { AuthService } from '../service/auth.service';
import { ThemeService } from '../service/theme.service';
import { ProjectMemberService } from '../member/service/project-member.service';
import { ProjectService } from '../board/service/project.service';
import { DecodeService } from '../service/decode.service';
import { InvitationStatus, ProjectRole } from '../member/model/project-member.model';
import { NotificationService } from '../notification/service/notification.service';
import { AppNotification } from '../notification/model/notification.model';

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
    notificationsOpen = false;
    notifications: AppNotification[] = [];
    unreadCount = 0;
    pageEyebrow = '';
    pageTitle = '';
    activeBoardName = '';

    private subs = new Subscription();

    constructor(
        public layoutService: LayoutService,
        private authService: AuthService,
        public themeService: ThemeService,
        public memberService: ProjectMemberService,
        private projectService: ProjectService,
        public notificationService: NotificationService,
        private decodeService: DecodeService,
        private router: Router,
        private cdr: ChangeDetectorRef,
    ) {}

    ngOnInit(): void {
        this.updatePageCtx(this.router.url);
        this.subs.add(
            this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe((e: any) => {
                this.updatePageCtx(e.urlAfterRedirects);
                this.cdr.markForCheck();
            })
        );

        this.subs.add(this.memberService.invitations$.subscribe(inv => {
            this.pendingInviteCount = inv.length;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.projectService.activeBoard$.subscribe(active => {
            this.activeBoardName = active?.boardName ?? '';
            if (this.router.url.startsWith('/board')) {
                this.pageTitle = this.activeBoardName || '';
                this.cdr.markForCheck();
            }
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

        this.subs.add(this.notificationService.notifications$.subscribe(notifications => {
            this.notifications = notifications;
            this.cdr.markForCheck();
        }));

        this.subs.add(this.notificationService.unreadCount$.subscribe(count => {
            this.unreadCount = count;
            this.cdr.markForCheck();
        }));

        this.notificationService.loadNotifications().subscribe();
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
        if (this.profileMenuOpen) this.notificationsOpen = false;
        this.cdr.markForCheck();
    }

    toggleNotifications(e: MouseEvent): void {
        e.stopPropagation();
        this.notificationsOpen = !this.notificationsOpen;
        if (this.notificationsOpen) this.profileMenuOpen = false;
        this.cdr.markForCheck();
    }

    onNotificationClick(n: AppNotification): void {
        this.notificationsOpen = false;
        if (!n.isRead) this.notificationService.markAsRead(n.id).subscribe();

        if (n.type === 'NewFollower') {
            this.router.navigate(['/u', n.actorUserName]);
        } else if (n.type === 'ProjectInvite') {
            this.openMembers.emit('invitations');
        }
        this.cdr.markForCheck();
    }

    markAllNotificationsRead(): void {
        this.notificationService.markAllAsRead().subscribe();
    }

    getNotificationText(n: AppNotification): string {
        const name = n.actorFullName?.trim() || n.actorUserName;
        if (n.type === 'NewFollower') return `${name} started following you`;
        if (n.type === 'ProjectInvite') return `${name} invited you to ${n.projectName ? '"' + n.projectName + '"' : 'a project'}`;
        return '';
    }

    timeAgo(dateStr: string): string {
        const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
        if (seconds < 60) return 'just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        return `${days}d ago`;
    }

    @HostListener('document:click')
    onDocumentClick(): void {
        if (this.profileMenuOpen) { this.profileMenuOpen = false; this.cdr.markForCheck(); }
        if (this.notificationsOpen) { this.notificationsOpen = false; this.cdr.markForCheck(); }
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
        this.notificationService.resetAll();
        this.profileMenuOpen = false;
        this.authService.logout();
    }

    goToFeed(): void {
        this.profileMenuOpen = false;
        this.router.navigate(['/feed']);
    }

    get isOnFeed(): boolean {
        return this.router.url.startsWith('/feed');
    }

    private updatePageCtx(url: string): void {
        if (!url || url === '/' || url === '') {
            this.pageEyebrow = 'PROJELERİNİZ';
            this.pageTitle   = 'Mission Control';
        } else if (url.startsWith('/feed')) {
            this.pageEyebrow = 'KEŞFET';
            this.pageTitle   = 'Discover';
        } else if (url.startsWith('/u/')) {
            const uname = url.split('/')[2]?.split('?')[0] ?? '';
            this.pageEyebrow = 'PROFİL';
            this.pageTitle   = '@' + uname;
        } else if (url.startsWith('/board')) {
            this.pageEyebrow = 'BOARD';
            this.pageTitle   = this.activeBoardName || '';
        } else {
            this.pageEyebrow = '';
            this.pageTitle   = '';
        }
    }
}
