using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Infrastructure.Configurations;

internal sealed class ProjectCommentConfiguration : IEntityTypeConfiguration<ProjectComment>
{
    public void Configure(EntityTypeBuilder<ProjectComment> builder)
    {
        builder.ToTable("ProjectComments");

        builder.HasOne(c => c.Project)
               .WithMany(p => p.Comments)
               .HasForeignKey(c => c.ProjectId)
               .OnDelete(DeleteBehavior.Cascade);

        // Threaded replies — self reference. Restrict so deleting a parent never
        // cascades a whole subtree away; we soft-delete and keep tombstones instead.
        builder.HasOne(c => c.Parent)
               .WithMany(c => c.Replies)
               .HasForeignKey(c => c.ParentCommentId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(c => c.Author)
               .WithMany()
               .HasForeignKey(c => c.AuthorId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.Property(c => c.Content)
               .IsRequired()
               .HasMaxLength(4000);

        builder.HasIndex(c => new { c.ProjectId, c.ParentCommentId, c.CreatedDate });
    }
}
