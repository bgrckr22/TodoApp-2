import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { StoryboardComponent } from './storyboard.component';

const routes = [
  { path: '', component: StoryboardComponent },
  { path: ':id', component: StoryboardComponent },
];

@NgModule({
  declarations: [StoryboardComponent],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule.forChild(routes),
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class StoryboardModule { }
