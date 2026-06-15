import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ProfileComponent } from './profile.component';
import { FollowListModalComponent } from './components/follow-list-modal/follow-list-modal.component';
import { PhotoCropModalComponent } from './components/photo-crop-modal/photo-crop-modal.component';

const routes: Routes = [
  { path: ':username', component: ProfileComponent },
];

@NgModule({
  declarations: [ProfileComponent, FollowListModalComponent, PhotoCropModalComponent],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule.forChild(routes),
  ],
})
export class ProfileModule {}
