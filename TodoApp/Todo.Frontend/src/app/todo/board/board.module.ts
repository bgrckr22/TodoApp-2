import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BoardComponent } from './components/board/board.component';
import { DrawingCanvasComponent } from './components/drawing-canvas/drawing-canvas.component';
import { ActivityFeedComponent } from './components/activity-feed/activity-feed.component';
import { RouterModule } from '@angular/router';

const routes = [{ path: '', component: BoardComponent }];

@NgModule({
  declarations: [
    BoardComponent,
    DrawingCanvasComponent,
    ActivityFeedComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule.forChild(routes),
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class BoardModule { }
