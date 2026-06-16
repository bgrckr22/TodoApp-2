import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DashboardComponent } from './dashboard.component';
import { MemberModule } from '../member/member.module';
import { CoachTargetDirective } from '../shared/coach/coach-target.directive';
import { CommentsModule } from '../comments/comments.module';

@NgModule({
  declarations: [DashboardComponent],
  imports: [
    CommonModule,
    RouterModule.forChild([{ path: '', component: DashboardComponent }]),
    MemberModule,
    CoachTargetDirective,
    CommentsModule,
  ],
})
export class DashboardModule {}
