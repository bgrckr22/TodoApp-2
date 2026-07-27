import { CommonModule } from '@angular/common';
import { HttpClientModule } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { PetTrackDashboardComponent } from './pettrack-dashboard.component';

@NgModule({
  declarations: [PetTrackDashboardComponent],
  imports: [CommonModule, FormsModule, HttpClientModule, RouterModule.forChild([{ path: '', component: PetTrackDashboardComponent }])]
})
export class PetTrackModule {}
