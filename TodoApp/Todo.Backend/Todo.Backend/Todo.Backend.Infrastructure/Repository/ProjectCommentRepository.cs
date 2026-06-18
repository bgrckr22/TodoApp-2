using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class ProjectCommentRepository
    : Repository<ProjectComment, ApplicationDbContext>, IProjectCommentRepository
{
    public ProjectCommentRepository(ApplicationDbContext context) : base(context) { }
}
