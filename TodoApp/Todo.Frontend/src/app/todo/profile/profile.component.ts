import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { ProfileService, UserProfile, ActivityDay } from './profile.service';
import { UserFollowService } from '../feed/service/user-follow.service';
import { ProjectService, Project, ProjectVisibility } from '../board/service/project.service';
import { ThemeService, ThemeId } from '../service/theme.service';

export type ProfileTab = 'projects' | 'activity' | 'starred';

const AVATAR_PALETTE = ['#6366f1', '#06b6d4', '#ec4899', '#10b981', '#f59e0b', '#a855f7'];
const COVER_GRADIENTS = [
  'linear-gradient(135deg,#1e1b4b 0%,#312e81 50%,#0f172a 100%)',
  'linear-gradient(135deg,#0c4a6e 0%,#075985 50%,#0f172a 100%)',
  'linear-gradient(135deg,#1a1a2e 0%,#16213e 50%,#0f3460 100%)',
  'linear-gradient(135deg,#13111c 0%,#2d1b69 50%,#11001c 100%)',
  'linear-gradient(135deg,#0d1117 0%,#161b22 40%,#1f2937 100%)',
];

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent implements OnInit, OnDestroy {

  readonly ProjectVisibility = ProjectVisibility;

  username = '';
  profile: UserProfile | null = null;
  projects: Project[] = [];
  activityDays: ActivityDay[] = [];

  loading = true;
  loadingProjects = true;
  activeTab: ProfileTab = 'projects';
  editMode = false;

  starredProjects: Project[] = [];
  loadingStarred = false;
  private starredLoadedFor: string | null = null;

  showFollowModal = false;
  followModalTab: 'followers' | 'following' = 'followers';

  // Edit form fields
  editBio = '';
  editLocation = '';
  editTags = '';
  editFirstName = '';
  editLastName = '';
  savingProfile = false;

  // Photo crop modal
  cropTarget: 'avatar' | 'cover' | null = null;
  cropImageSrc: string | null = null;

  private subs = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private profileService: ProfileService,
    private followService: UserFollowService,
    private projectService: ProjectService,
    public themeService: ThemeService,
    private cdr: ChangeDetectorRef,
  ) {}

  /** Live-apply the chosen theme and persist it (client-side preference). */
  selectTheme(id: ThemeId): void {
    this.themeService.setTheme(id);
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    this.subs.add(
      this.route.paramMap.pipe(
        switchMap(params => {
          const username = params.get('username') ?? '';
          this.username = username;
          this.loading = true;
          this.loadingProjects = true;
          this.profile = null;
          this.projects = [];
          this.activityDays = [];
          this.starredProjects = [];
          this.starredLoadedFor = null;
          this.cdr.markForCheck();

          return forkJoin({
            profile: this.profileService.getProfile(username).pipe(catchError(() => of(null))),
            projects: this.profileService.getProjects(username).pipe(catchError(() => of(null))),
            activity: this.profileService.getActivity(username).pipe(catchError(() => of(null))),
          });
        })
      ).subscribe(({ profile, projects, activity }) => {
        this.profile = profile?.data ?? profile ?? null;
        this.projects = projects?.data ?? projects ?? [];
        this.activityDays = activity?.data ?? activity ?? [];
        this.loading = false;
        this.loadingProjects = false;
        this.cdr.markForCheck();
      })
    );
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  // ── Navigation ───────────────────────────────────────────────────────────

  openProject(project: Project): void {
    const board = project.boards?.[0];
    if (!board) return;
    this.projectService.setExternalProject(project);
    this.projectService.selectBoard(board.id, board.name);
    this.router.navigate(['/board']);
  }

  // ── Follow ───────────────────────────────────────────────────────────────

  toggleFollow(): void {
    if (!this.profile) return;
    const user = {
      userId: this.profile.id,
      fullName: this.profile.fullName,
      userName: this.profile.userName,
      email: '',
      isFollowedByMe: this.profile.isFollowedByMe,
    };
    this.subs.add(
      this.followService.toggleFollow(user, []).subscribe({
        next: () => {
          if (!this.profile) return;
          const wasFollowing = this.profile.isFollowedByMe;
          this.profile = {
            ...this.profile,
            isFollowedByMe: !wasFollowing,
            followerCount: this.profile.followerCount + (wasFollowing ? -1 : 1),
          };
          this.cdr.markForCheck();
        },
      })
    );
  }

  // ── Follower / following modal ────────────────────────────────────────────

  openFollowModal(tab: 'followers' | 'following'): void {
    this.followModalTab = tab;
    this.showFollowModal = true;
    this.cdr.markForCheck();
  }

  closeFollowModal(): void {
    this.showFollowModal = false;
    this.cdr.markForCheck();
  }

  // ── Edit (own profile) ───────────────────────────────────────────────────

  openEditMode(): void {
    if (!this.profile) return;
    this.editBio = this.profile.bio ?? '';
    this.editLocation = this.profile.location ?? '';
    this.editTags = this.profile.tags.join(', ');
    this.editFirstName = this.profile.firstName ?? '';
    this.editLastName = this.profile.lastName ?? '';
    this.editMode = true;
    this.cdr.markForCheck();
  }

  cancelEdit(): void {
    this.editMode = false;
    this.cdr.markForCheck();
  }

  saveProfile(): void {
    if (!this.profile || this.savingProfile) return;
    this.savingProfile = true;

    const tagsStr = this.editTags.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean).join(',');
    const firstName = this.editFirstName.trim();
    const lastName = this.editLastName.trim();

    this.subs.add(
      this.profileService.updateProfile({
        bio: this.editBio || undefined,
        location: this.editLocation || undefined,
        tags: tagsStr || undefined,
        firstName: firstName || undefined,
        lastName: lastName || undefined,
      }).subscribe({
        next: () => {
          if (!this.profile) return;
          this.profile = {
            ...this.profile,
            bio: this.editBio || undefined,
            location: this.editLocation || undefined,
            tags: tagsStr ? tagsStr.split(',') : [],
            firstName: firstName || this.profile.firstName,
            lastName: lastName || this.profile.lastName,
            fullName: `${firstName || this.profile.firstName} ${lastName || this.profile.lastName}`.trim(),
          };
          this.editMode = false;
          this.savingProfile = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.savingProfile = false;
          this.cdr.markForCheck();
        },
      })
    );
  }

  // ── Avatar / cover photo upload ──────────────────────────────────────────

  onPhotoFileSelected(event: Event, target: 'avatar' | 'cover'): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      this.cropTarget = target;
      this.cropImageSrc = reader.result as string;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  onCropCancel(): void {
    this.cropTarget = null;
    this.cropImageSrc = null;
    this.cdr.markForCheck();
  }

  onCropConfirm(dataUrl: string): void {
    if (!this.profile) return;
    const target = this.cropTarget;
    this.cropTarget = null;
    this.cropImageSrc = null;
    this.cdr.markForCheck();

    const update = target === 'avatar' ? { avatarUrl: dataUrl } : { coverImageUrl: dataUrl };
    this.subs.add(
      this.profileService.updateProfile(update).subscribe({
        next: () => {
          if (!this.profile) return;
          this.profile = { ...this.profile, ...update };
          this.cdr.markForCheck();
        },
      })
    );
  }

  // ── Star project ─────────────────────────────────────────────────────────

  toggleStarProject(project: Project, event: MouseEvent): void {
    event.stopPropagation();
    this.subs.add(
      this.projectService.toggleStar(project, [this.projects]).subscribe({
        next: () => this.cdr.markForCheck(),
      })
    );
  }

  // ── Activity heatmap helpers ─────────────────────────────────────────────

  get heatmapWeeks(): { date: string; count: number; opacity: number }[][] {
    const today = new Date();
    const start = new Date(today);
    start.setMonth(start.getMonth() - 6);
    // rewind to Monday of start week
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));

    const byDate = new Map(this.activityDays.map(d => [d.date.split('T')[0], d.count]));
    const maxCount = Math.max(...this.activityDays.map(d => d.count), 1);

    const weeks: { date: string; count: number; opacity: number }[][] = [];
    const cur = new Date(start);
    while (cur <= today) {
      const week: { date: string; count: number; opacity: number }[] = [];
      for (let d = 0; d < 7; d++) {
        const key = cur.toISOString().split('T')[0];
        const count = byDate.get(key) ?? 0;
        const ratio = count / maxCount;
        const opacity = count === 0 ? 0.07 : ratio > 0.75 ? 0.9 : ratio > 0.5 ? 0.55 : ratio > 0.25 ? 0.3 : 0.15;
        week.push({ date: key, count, opacity });
        cur.setDate(cur.getDate() + 1);
      }
      weeks.push(week);
    }
    return weeks;
  }

  // ── Display helpers ──────────────────────────────────────────────────────

  coverGradient(username: string): string {
    let hash = 0;
    for (let i = 0; i < username.length; i++) hash = (hash * 31 + username.charCodeAt(i)) >>> 0;
    return COVER_GRADIENTS[hash % COVER_GRADIENTS.length];
  }

  avatarColor(id: string): string {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  }

  initial(name?: string): string {
    return (name ?? '?').trim().charAt(0).toUpperCase() || '?';
  }

  projectAccent(index: number): string {
    const accents = ['#3730a3', '#0e7490', '#6d28d9', '#065f46', '#92400e', '#be185d'];
    return accents[index % accents.length];
  }

  timeAgo(dateStr?: string): string {
    if (!dateStr) return '';
    const then = new Date(dateStr).getTime();
    if (isNaN(then)) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
    if (diffSec < 60)          return 'az önce';
    if (diffSec < 3600)        return `${Math.floor(diffSec / 60)} dk önce`;
    if (diffSec < 86400)       return `${Math.floor(diffSec / 3600)} sa önce`;
    if (diffSec < 86400 * 30)  return `${Math.floor(diffSec / 86400)} gün önce`;
    if (diffSec < 86400 * 365) return `${Math.floor(diffSec / (86400 * 30))} ay önce`;
    return `${Math.floor(diffSec / (86400 * 365))} yıl önce`;
  }

  setTab(tab: ProfileTab): void {
    this.activeTab = tab;
    if (tab === 'starred' && this.starredLoadedFor !== this.username) {
      this.loadingStarred = true;
      this.starredLoadedFor = this.username;
      this.subs.add(
        this.profileService.getStarredProjects(this.username).pipe(catchError(() => of(null))).subscribe(res => {
          this.starredProjects = res?.data ?? res ?? [];
          this.loadingStarred = false;
          this.cdr.markForCheck();
        })
      );
    }
    this.cdr.markForCheck();
  }

  trackProject(_i: number, p: Project): string { return p.id; }
  trackStarred(_i: number, p: Project): string { return p.id; }

  getCoverStyle(url?: string, username?: string): { [key: string]: string } {
    if (url) return { background: `url(${url}) center/cover` };
    return { background: this.coverGradient(username ?? '') };
  }
}
