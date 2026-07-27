using Todo.Backend.Domain.Entities;
using GenericRepository;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Todo.Backend.Infrastructure.Context;
public sealed class ApplicationDbContext : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>, IUnitOfWork
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options)
    {

    }

    public DbSet<Domain.Entities.Todo> Todos{ get; set; }
    public DbSet<Tag> Tags{ get; set; }
    public DbSet<TodoTag> TodoTags{ get; set; }
<<<<<<< Updated upstream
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
    public DbSet<Notification> Notifications { get; set; }
    public DbSet<ProjectComment> ProjectComments { get; set; }
=======
    public DbSet<Pet> Pets { get; set; }
    public DbSet<TrackerDevice> TrackerDevices { get; set; }
    public DbSet<ActivityRecord> ActivityRecords { get; set; }
    public DbSet<Vaccination> Vaccinations { get; set; }
    public DbSet<VeterinaryAppointment> VeterinaryAppointments { get; set; }
    public DbSet<Alert> Alerts { get; set; }
>>>>>>> Stashed changes


    protected override void OnModelCreating(ModelBuilder builder)
    {
        builder.ApplyConfigurationsFromAssembly(typeof(DependencyInjection).Assembly);
        builder.Entity<ActivityRecord>().Property(p => p.TemperatureCelsius).HasPrecision(4, 1);
        builder.Ignore<IdentityUserClaim<Guid>>();
        builder.Ignore<IdentityUserLogin<Guid>>();
        builder.Ignore<IdentityRoleClaim<Guid>>();
        builder.Ignore<IdentityUserToken<Guid>>();

        // User<->Role join table — required for UserManager.AddToRoleAsync/IsInRoleAsync/GetRolesAsync.
        builder.Entity<IdentityUserRole<Guid>>(b =>
        {
            b.HasKey(ur => new { ur.UserId, ur.RoleId });
            b.ToTable("UserRoles");
        });

        builder.Entity<AppUser>(b =>
            b.HasMany<IdentityUserRole<Guid>>().WithOne().HasForeignKey(ur => ur.UserId).IsRequired());

        builder.Entity<IdentityRole<Guid>>(b =>
            b.HasMany<IdentityUserRole<Guid>>().WithOne().HasForeignKey(ur => ur.RoleId).IsRequired());
    }
}
