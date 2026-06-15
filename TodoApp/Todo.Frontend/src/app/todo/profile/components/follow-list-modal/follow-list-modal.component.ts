import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component,
  EventEmitter, Input, OnChanges, Output,
} from '@angular/core';
import { Router } from '@angular/router';
import { UserFollowService, UserFollowSummary } from '../../../feed/service/user-follow.service';
import { DecodeService } from '../../../service/decode.service';

@Component({
  selector: 'app-follow-list-modal',
  templateUrl: './follow-list-modal.component.html',
  styleUrls: ['./follow-list-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowListModalComponent implements OnChanges {

  @Input() userId!: string;
  @Input() initialTab: 'followers' | 'following' = 'followers';
  @Input() followerCount = 0;
  @Input() followingCount = 0;
  @Output() close = new EventEmitter<void>();

  activeTab: 'followers' | 'following' = 'followers';
  followers: UserFollowSummary[] = [];
  following: UserFollowSummary[] = [];
  loadingFollowers = false;
  loadingFollowing = false;
  currentUserId: string | null = null;

  constructor(
    private followService: UserFollowService,
    private decodeService: DecodeService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(): void {
    this.currentUserId = this.decodeService.getUserId();
    this.activeTab = this.initialTab;
    this.loadFollowers();
    this.loadFollowing();
  }

  setTab(tab: 'followers' | 'following'): void {
    this.activeTab = tab;
    this.cdr.markForCheck();
  }

  toggleFollow(user: UserFollowSummary): void {
    this.followService.toggleFollow(user, [this.followers, this.following]).subscribe({
      next: () => this.cdr.markForCheck(),
    });
  }

  navigateToProfile(userName: string): void {
    if (!userName) return;
    this.close.emit();
    this.router.navigate(['/u', userName]);
  }

  initials(name: string): string {
    return name.split(' ').map(w => w[0] ?? '').join('').toUpperCase().slice(0, 2);
  }

  avatarColor(userId: string): string {
    const colors = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444'];
    let h = 0;
    for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) & 0xffffffff;
    return colors[Math.abs(h) % colors.length];
  }

  private loadFollowers(): void {
    if (!this.userId) return;
    this.loadingFollowers = true;
    this.followService.getFollowers(this.userId).subscribe(res => {
      this.followers = res?.data ?? res ?? [];
      this.loadingFollowers = false;
      this.cdr.markForCheck();
    });
  }

  private loadFollowing(): void {
    if (!this.userId) return;
    this.loadingFollowing = true;
    this.followService.getFollowing(this.userId).subscribe(res => {
      this.following = res?.data ?? res ?? [];
      this.loadingFollowing = false;
      this.cdr.markForCheck();
    });
  }
}
