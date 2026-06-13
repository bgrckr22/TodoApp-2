namespace Todo.Backend.Domain.Dtos
{
    public sealed class PagedResult<T>
    {
        public List<T> Items { get; set; } = new();
        public int Page { get; set; }
        public int PageSize { get; set; }
        public int TotalCount { get; set; }
        public bool HasMore => (long)Page * PageSize < TotalCount;
    }
}
