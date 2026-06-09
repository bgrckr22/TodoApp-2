using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Infrastructure.Configurations;

internal sealed class ProjectStarConfiguration : IEntityTypeConfiguration<ProjectStar>
{
    public void Configure(EntityTypeBuilder<ProjectStar> builder)
    {
        builder.ToTable("ProjectStars");

        builder.HasOne(s => s.Project)
               .WithMany(p => p.Stars)
               .HasForeignKey(s => s.ProjectId)
               .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(s => s.User)
               .WithMany()
               .HasForeignKey(s => s.UserId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(s => new { s.ProjectId, s.UserId }).IsUnique();
    }
}
