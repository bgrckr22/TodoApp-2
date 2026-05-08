
namespace Todo.Backend.Domain.Entities
{
    public class BoardViewport : BaseEntity
    {
        public Guid BoardId { get; set; }
        public Guid UserId { get; set; }

        public double OffsetX { get; set; }
        public double OffsetY { get; set; }  
        public double ZoomLevel { get; set; }
        public double ScreenWidth { get; set; }
        public double ScreenHeight { get; set; }
        public Board Board { get; set; } = default!;
        public AppUser User { get; set; } = default!;
    }
}