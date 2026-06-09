using Todo.Backend.Domain.Entities;
using GenericRepository;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Todo.Backend.Infrastructure.Context;
internal sealed class ApplicationDbContext : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>, IUnitOfWork
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options)
    {

    }

    public DbSet<Domain.Entities.Todo> Todos{ get; set; }
    public DbSet<Tag> Tags{ get; set; }
    public DbSet<TodoTag> TodoTags{ get; set; }
    public DbSet<Board> Boards { get; set; }
    public DbSet<BoardViewport> BoardViewports { get; set; }
    public DbSet<Edge> Edges{ get; set; }
    public DbSet<Node> Nodes { get; set; }
    public DbSet<Project> Projects{ get; set; }
    public DbSet<ProjectMembership> ProjectMemberships { get; set; }
    public DbSet<TodoItem> TodoItems { get; set; }
    public DbSet<NodeFile> NodeFiles { get; set; }
    public DbSet<UserFollow> UserFollows { get; set; }
    public DbSet<ProjectStar> ProjectStars { get; set; }


    protected override void OnModelCreating(ModelBuilder builder)
    {
        builder.ApplyConfigurationsFromAssembly(typeof(DependencyInjection).Assembly);
        builder.Ignore<IdentityUserClaim<Guid>>();
        builder.Ignore<IdentityUserLogin<Guid>>();
        builder.Ignore<IdentityRoleClaim<Guid>>();
        builder.Ignore<IdentityUserToken<Guid>>();
        builder.Ignore<IdentityUserRole<Guid>>();

    }
}
